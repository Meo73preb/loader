"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const store = require("./store");
const { planChunks, summarizePlan } = require("./lua-tools");
const { obfuscate } = require("./lua-obfuscator");
const {
  CHUNK_COUNT,
  CLIENT_VERIFY_SALT,
  DEAD_CODE,
  KEY_PEPPER,
  SESSION_TTL_MS,
  hmacHex,
  hashHwid,
  hashUserKey,
  sha256,
  timingEqual,
} = require("./security");

const VERSION = require("../package.json").version;
const CLIENT_DIR = path.join(__dirname, "..", "client");
// Bind rolling secret với cả CLIENT_VERIFY_SALT để rotate salt làm vô hiệu phiên cũ — tăng bảo mật
const ROLLING_SECRET = sha256(`hashlab-rolling:v2:${KEY_PEPPER}:${CLIENT_VERIFY_SALT}`);
const OBFUSCATE_ENABLED = process.env.OBFUSCATE_LOADER !== "0";
const OBFUSCATE_CHUNKS = process.env.OBFUSCATE_CHUNKS === "1"; // tuỳ chọn: làm rối từng chunk (tăng entropy, tăng size)
const DESIRED_CHUNKS = CHUNK_COUNT;

/** @type {Map<string, object>} */
const sessions = new Map();

/** Cache bootstrap đã làm rối cho tới khi cấu hình/nội dung thay đổi. */
let bootstrapCache = { key: "", output: "" };

function parseBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body || "");
  const params = new URLSearchParams(raw);
  const output = {};
  for (const [key, value] of params.entries()) output[key] = value;
  return output;
}

function deadCode() {
  if (!DEAD_CODE) return "";
  // v1.4 hardened dead code — đa hình 4 template, chống signature tĩnh
  const style = crypto.randomInt(0, 4);
  const name = `_0x${crypto.randomBytes(3).toString("hex")}`;
  const value = crypto.randomInt(1000, 90000);
  const noise = crypto.randomBytes(5).toString("hex");
  if (style === 0) return `local ${name} = ${value}\nif ${name} == ${value + 1} then print("${noise}") end\n`;
  if (style === 1) return `local ${name}={${value},${value + 1}} if #${name}==999 then print("${noise}") end\n`;
  if (style === 2) return `local ${name}=function(a) return a+${value} end if ${name}(${value})==0 then print("${noise}") end\n`;
  return `local ${name}=${value} repeat ${name}=${name}-1 until ${name}<=${value - 3}\n`;
}

function fileExists(name) {
  try {
    return Boolean(store.readFile(name));
  } catch {
    return false;
  }
}

function pickFile(requested) {
  const db = store.getDb();
  const candidate = store.sanitizeName(requested);
  if (candidate && db.files.some((file) => file.name === candidate)) return candidate;
  if (fileExists(db.settings.defaultFile)) return db.settings.defaultFile;
  if (fileExists("example")) return "example";
  return db.files[0]?.name || null;
}

function initSession({ key, hwid, file }) {
  if (!key || typeof key !== "string" || key.length < 6) {
    return { status: 400, error: "Thiếu key." };
  }
  if (!hwid || typeof hwid !== "string" || hwid.length < 4) {
    return { status: 400, error: "Thiếu HWID thiết bị." };
  }
  // Giới hạn độ dài HWID để chống DoS qua hash
  if (hwid.length > 512) return { status: 400, error: "HWID quá dài." };
  if (typeof file === "string" && file.length > 64) return { status: 400, error: "Tên file quá dài." };

  const record = store.findKeyByHash(hashUserKey(key));
  const unusable = store.keyIsUsable(record);
  if (unusable) {
    store.audit("loader", "init.denied", record ? `${record.id}: ${unusable}` : "key không tồn tại");
    return { status: 403, error: unusable };
  }

  const device = hashHwid(hwid);
  const bindError = store.bindDevice(record, device);
  if (bindError) {
    store.audit(`key:${record.id}`, "init.device-limit", bindError);
    return { status: 403, error: bindError };
  }

  const chosen = pickFile(file);
  const source = chosen ? store.readFile(chosen) : null;
  if (!source) {
    return { status: 503, error: "Server chưa có payload. Hãy upload file trong Admin." };
  }

  const plan = planChunks(source, DESIRED_CHUNKS);
  if (!plan.chunks.length) {
    return { status: 503, error: "Payload rỗng hoặc chỉ chứa chú thích." };
  }

  const sessionId = crypto.randomBytes(16).toString("hex");
  const nonce = crypto.randomBytes(12).toString("hex");
  const dynamicSha = sha256(`${sessionId}|${nonce}|0|${ROLLING_SECRET}`);

  const session = {
    id: sessionId,
    nonce,
    keyHash: record.hash,
    keyId: record.id,
    file: chosen,
    chunkMode: plan.mode,
    chunks: plan.chunks.map((chunk) => chunk.code),
    steps: plan.chunks.map((chunk) => chunk.percent),
    step: 0,
    dynamicSha,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(sessionId, session);

  store.audit(
    `key:${record.id}`,
    "init.ok",
    `file=${chosen} devices=${record.devices.length} chunks=${session.chunks.length} mode=${plan.mode}`,
  );
  if (!plan.balanced) {
    store.audit("loader", "payload.warning", `${chosen}: ${plan.warnings.join(" | ").slice(0, 200)}`);
  }

  return {
    status: 200,
    session,
    file: chosen,
    steps: session.chunks.length,
    mode: plan.mode,
    warnings: plan.warnings,
    interval: 40,
    expiresIn: SESSION_TTL_MS,
  };
}

function streamChunk({ session: sessionId, sha }) {
  if (!sessionId || !sha) return { status: 400, error: "Thiếu session hoặc sha." };
  if (typeof sessionId !== "string" || sessionId.length !== 32) return { status: 400, error: "Session không hợp lệ." };
  if (typeof sha !== "string" || !/^[a-f0-9]{64}$/.test(sha)) return { status: 400, error: "SHA không hợp lệ." };

  const session = sessions.get(String(sessionId));
  if (!session) return { status: 403, error: "Phiên không tồn tại hoặc đã kết thúc." };
  if (Date.now() > session.expiresAt) {
    sessions.delete(session.id);
    return { status: 403, error: "Phiên đã hết hạn. Hãy khởi động lại loader." };
  }
  if (!timingEqual(sha, session.dynamicSha)) {
    sessions.delete(session.id);
    store.audit("loader", "stream.replay", `session=${session.id.slice(0, 8)}`);
    return { status: 403, error: "SHA cuốn chiếu không hợp lệ hoặc đã được dùng." };
  }

  const index = session.step;
  const percent = session.steps[index];
  let chunk = `${deadCode()}${session.chunks[index]}\n${deadCode()}`;

  // Tuỳ chọn obfuscate từng chunk — tăng độ khó dump nhưng tăng tải server
  if (OBFUSCATE_CHUNKS && chunk.length > 120) {
    try {
      // Chỉ obfuscate nếu chunk đủ lớn để không làm vỡ timeout
      chunk = obfuscate(chunk, { header: `chunk ${index + 1}/${session.steps.length} · ${session.file} · v${VERSION}` });
    } catch (_) {
      // fallback giữ nguyên chunk
    }
  }

  const signature = hmacHex(
    CLIENT_VERIFY_SALT,
    `${chunk}|${percent}|${session.id}|${session.dynamicSha}`,
  );

  const current = session.dynamicSha;
  const done = index === session.steps.length - 1;
  let next = "-";
  if (!done) {
    next = sha256(`${current}|${percent}|${ROLLING_SECRET}`);
    session.dynamicSha = next;
    session.step += 1;
    session.expiresAt = Date.now() + SESSION_TTL_MS;
  } else {
    sessions.delete(session.id);
  }

  return {
    status: 200,
    percent,
    signature,
    chunk,
    next,
    done,
    file: session.file,
    step: index + 1,
    total: session.steps.length,
  };
}

function readClientFile(name) {
  const allowed = new Set(["loader.lua", "sha256.lua", "protected_env.lua", "bootstrap.lua", "fingerprint.lua"]);
  if (!allowed.has(name)) return null;
  return fs.readFileSync(path.join(CLIENT_DIR, name), "utf8");
}

/** Escape một giá trị trước khi chèn vào chuỗi Lua trong dấu ngoặc kép. */
function luaString(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, " ")
    .slice(0, 512);
}

function buildBootstrap(baseUrl) {
  const sha = fs.readFileSync(path.join(CLIENT_DIR, "sha256.lua"), "utf8");
  const env = fs.readFileSync(path.join(CLIENT_DIR, "protected_env.lua"), "utf8");
  const fp = fs.readFileSync(path.join(CLIENT_DIR, "fingerprint.lua"), "utf8");
  const boot = fs.readFileSync(path.join(CLIENT_DIR, "bootstrap.lua"), "utf8");
  const defaultFile = store.getDb().settings.defaultFile || "example";

  const raw =
    `--[[  HashLab loader · bootstrap được tạo tự động bởi server\n` +
    `      API: ${luaString(baseUrl)}\n      file: ${luaString(defaultFile)}\n      Không lưu key trong file này.  ]]\n\n` +
    sha +
    "\n\n" +
    env +
    "\n\n" +
    fp +
    "\n\n" +
    boot
      .replaceAll("__API_BASE__", luaString(baseUrl))
      .replaceAll("__ENTRY_FILE__", luaString(defaultFile))
      .replaceAll("__CLIENT_SALT__", luaString(CLIENT_VERIFY_SALT));

  if (!OBFUSCATE_ENABLED) return raw;

  const cacheKey = sha256(raw);
  if (bootstrapCache.key === cacheKey && bootstrapCache.output) return bootstrapCache.output;

  const output = obfuscate(raw, {
    header: `HashLab secure loader v${VERSION} · bootstrap tự động · mã nguồn đã được làm rối · chỉ giữ comment này`,
  });
  bootstrapCache = { key: cacheKey, output };
  return output;
}

function describeFilePlan(name, content) {
  return summarizePlan(planChunks(content, DESIRED_CHUNKS));
}

function cleanupSessions() {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now > session.expiresAt) sessions.delete(id);
  }
}

setInterval(cleanupSessions, 15000).unref();

module.exports = {
  DESIRED_CHUNKS,
  buildBootstrap,
  describeFilePlan,
  initSession,
  parseBody,
  readClientFile,
  streamChunk,
  sessions,
};
