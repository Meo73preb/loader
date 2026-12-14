"use strict";

/**
 * Resolve secrets for the server.
 *
 * Thứ tự ưu tiên:
 *   1. Biến môi trường (khuyến nghị cho production — Render Environment).
 *   2. File bí mật bền vững trong DATA_DIR (tự sinh ở lần chạy đầu).
 *
 * Nhờ lớp fallback này, service vẫn khởi động được khi bạn quên đặt
 * KEY_PEPPER... trên Render. Bí mật sinh ra được lưu cùng chỗ với db.json,
 * nên nếu db sống sót qua restart (Render Disk) thì key cũ vẫn so khớp.
 *
 * Muốn bắt buộc env (không tự sinh): đặt REQUIRE_ENV_SECRETS=1.
 *
 * LƯU Ý: filesystem Render Free là ephemeral. Nếu redeploy làm mất file
 * bí mật và db.json, toàn bộ key cũ sẽ không còn hiệu lực.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const SECRET_FILE = path.join(DATA_DIR, "secrets.json");
const ADMIN_SETUP_FILE = path.join(DATA_DIR, "SETUP_ADMIN_KEY.txt");
const STRICT = process.env.REQUIRE_ENV_SECRETS === "1";
const PLACEHOLDER = /thay-bang|dan-sha256|change-?me|your-service/i;

const SECRET_NAMES = [
  "KEY_PEPPER",
  "HWID_PEPPER",
  "CLIENT_VERIFY_SALT",
  "ADMIN_SESSION_SECRET",
];

function sha256(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

function isUsableEnvValue(value) {
  return typeof value === "string" && value.trim().length >= 16 && !PLACEHOLDER.test(value);
}

function isAdminHash(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value.trim().toLowerCase());
}

function generateHex() {
  return crypto.randomBytes(32).toString("hex");
}

function generateAdminKey() {
  return `ADM-${crypto.randomBytes(24).toString("base64url")}`;
}

function readSecretFile() {
  try {
    if (!fs.existsSync(SECRET_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SECRET_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    console.error(`[secrets] Không đọc được ${SECRET_FILE}: ${error.message}`);
    return {};
  }
}

function writeSecretFile(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temporary = `${SECRET_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(temporary, SECRET_FILE);
  try {
    fs.chmodSync(SECRET_FILE, 0o600);
  } catch {
    /* filesystem không hỗ trợ chmod */
  }
}

function writeAdminSetupFile(adminKey) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(
    ADMIN_SETUP_FILE,
    [
      "HashLab — admin key được sinh tự động vì ADMIN_KEY_SHA256 chưa có.",
      "",
      `Admin key: ${adminKey}`,
      "",
      "Đăng nhập tại /admin bằng key trên.",
      "Sau đó nên chuyển sang biến môi trường:",
      `  ADMIN_KEY_SHA256=${sha256(adminKey)}`,
      "Rồi xoá file này và đặt REQUIRE_ENV_SECRETS=1 (tuỳ chọn).",
      "",
      "KHÔNG commit file này. File nằm trong DATA_DIR, không public.",
    ].join("\n"),
    { mode: 0o600 },
  );
}

const stored = readSecretFile();
const resolved = {};
const status = {};
const warnings = [];

for (const name of SECRET_NAMES) {
  const fromEnv = isUsableEnvValue(process.env[name]);
  if (fromEnv) {
    resolved[name] = process.env[name].trim();
    status[name] = "env";
    continue;
  }

  if (process.env[name]) {
    warnings.push(
      `${name} trong env vẫn là giá trị mẫu/không hợp lệ — đã bỏ qua.`,
    );
  }

  if (STRICT) {
    console.error(`\n[FATAL] Thiếu ${name} hợp lệ và REQUIRE_ENV_SECRETS=1.`);
    console.error(`Sinh giá trị: openssl rand -hex 32`);
    console.error(`Render → Environment → thêm biến ${name}, sau đó redeploy.`);
    process.exit(1);
  }

  if (typeof stored[name] === "string" && stored[name].length >= 16) {
    resolved[name] = stored[name];
    status[name] = "file";
  } else {
    resolved[name] = generateHex();
    status[name] = "generated";
    stored[name] = resolved[name];
    warnings.push(
      `${name} chưa được đặt — đã sinh mới và lưu tại data/secrets.json.`,
    );
  }
}

const RESET_ADMIN = process.env.RESET_ADMIN_KEY === "1";
const adminFromEnv = !RESET_ADMIN && isAdminHash(process.env.ADMIN_KEY_SHA256);
let adminHash = RESET_ADMIN
  ? null
  : adminFromEnv
    ? process.env.ADMIN_KEY_SHA256.trim().toLowerCase()
    : isAdminHash(stored.adminKeySha256)
      ? stored.adminKeySha256
      : null;

let initialAdminKey = null;

if (!adminHash) {
  if (STRICT) {
    console.error("\n[FATAL] Thiếu ADMIN_KEY_SHA256 hợp lệ và REQUIRE_ENV_SECRETS=1.");
    console.error("Sinh admin key + hash: node tools/new-admin.js");
    process.exit(1);
  }
  initialAdminKey = generateAdminKey();
  adminHash = sha256(initialAdminKey);
  stored.adminKeySha256 = adminHash;
  stored.adminGeneratedAt = new Date().toISOString();
  writeAdminSetupFile(initialAdminKey);
  warnings.push(
    RESET_ADMIN
      ? "RESET_ADMIN_KEY=1 — đã sinh admin key mới, xem log / data/SETUP_ADMIN_KEY.txt."
      : "ADMIN_KEY_SHA256 chưa được đặt — đã sinh admin key mới, xem log / data/SETUP_ADMIN_KEY.txt.",
  );
}

try {
  writeSecretFile(stored);
} catch (error) {
  console.error(`[secrets] Không ghi được ${SECRET_FILE}: ${error.message}`);
  console.error("[secrets] Đang chạy với bí mật tạm trong bộ nhớ — key sẽ mất khi restart.");
  warnings.push(
    "Không ghi được data/secrets.json. Hãy đặt đủ secret trong Render Environment.",
  );
}

// Đưa giá trị đã resolve trở lại process.env để các module khác đọc.
for (const [name, value] of Object.entries(resolved)) {
  process.env[name] = value;
}
// Luôn dùng hash đã resolve (env, file hoặc key mới khi RESET_ADMIN_KEY=1).
process.env.ADMIN_KEY_SHA256 = adminHash;

const autoSecrets = Object.values(status).some((source) => source !== "env");

function describe() {
  return {
    dataDir: DATA_DIR,
    secretFile: SECRET_FILE,
    mode: autoSecrets ? "auto-fallback" : "env",
    strict: STRICT,
    sources: { ...status },
    adminFromEnv,
    adminSetupFile:
      !adminFromEnv && (initialAdminKey || fs.existsSync(ADMIN_SETUP_FILE))
        ? ADMIN_SETUP_FILE
        : null,
    warnings: [...warnings],
  };
}

module.exports = {
  ADMIN_SETUP_FILE,
  DATA_DIR,
  SECRET_FILE,
  autoSecrets,
  describe,
  initialAdminKey,
  isAdminHash,
  resolved,
  status,
  warnings,
};
