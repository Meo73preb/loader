"use strict";

const crypto = require("crypto");

const PLACEHOLDER = /thay-bang|dan-sha256|change-?me|your-service/i;

function requiredSecret(name, { allowDevFallback = true } = {}) {
  const value = (process.env[name] || "").trim();
  if (value.length >= 16 && !PLACEHOLDER.test(value)) return value;
  if (value && PLACEHOLDER.test(value)) {
    console.error(`\n[FATAL] ${name} vẫn đang là giá trị mẫu. Hãy sinh bí mật thật.`);
    if (process.env.NODE_ENV === "production") process.exit(1);
  }
  if (process.env.NODE_ENV === "production") {
    console.error(`\n[FATAL] Thiếu biến môi trường ${name} (tối thiểu 16 ký tự).`);
    console.error(`Sinh giá trị: openssl rand -hex 32`);
    process.exit(1);
  }
  if (!allowDevFallback) {
    throw new Error(`Missing required secret: ${name}`);
  }
  const generated = crypto.randomBytes(32).toString("hex");
  console.warn(`[DEV ONLY] ${name} chưa được đặt — dùng giá trị ngẫu nhiên tạm thời.`);
  return generated;
}

const KEY_PEPPER = requiredSecret("KEY_PEPPER");
const HWID_PEPPER = requiredSecret("HWID_PEPPER");
const CLIENT_VERIFY_SALT = requiredSecret("CLIENT_VERIFY_SALT");
const ADMIN_SESSION_SECRET = requiredSecret("ADMIN_SESSION_SECRET");
const ADMIN_KEY_SHA256 = (process.env.ADMIN_KEY_SHA256 || "").trim().toLowerCase();

if (process.env.NODE_ENV === "production" && !/^[a-f0-9]{64}$/.test(ADMIN_KEY_SHA256)) {
  console.error("\n[FATAL] ADMIN_KEY_SHA256 chưa được cấu hình (cần đúng 64 ký tự hex).");
  console.error("Sinh admin key + hash: node tools/new-admin.js");
  console.error("Không bao giờ đặt admin key thô trong biến môi trường.");
  process.exit(1);
}
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 120000);
const CHUNK_COUNT = Math.min(12, Math.max(3, Number(process.env.CHUNK_COUNT || 7)));
const DEAD_CODE = process.env.DEAD_CODE !== "0";
const MAX_FILE_BYTES = Number(process.env.MAX_FILE_BYTES || 524288);
const ADMIN_TOKEN_TTL_MS = Number(process.env.ADMIN_TOKEN_TTL_MIN || 60) * 60 * 1000;
const ADMIN_IP_ALLOWLIST = (process.env.ADMIN_IP_ALLOWLIST || "")
  .split(",")
  .map((entry) => entry.trim())
  .filter(Boolean);

function sha256(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

function hmacHex(key, message) {
  return crypto.createHmac("sha256", String(key)).update(String(message), "utf8").digest("hex");
}

/** Constant-time comparison for hex or plain strings of the same length. */
function timingEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

function hashUserKey(key) {
  return sha256(`${KEY_PEPPER}:user-key:${key}`);
}

function hashHwid(hwid) {
  return sha256(`${HWID_PEPPER}:hwid:${hwid}`);
}

function randomToken(bytes = 9) {
  return crypto.randomBytes(bytes).toString("hex").toUpperCase();
}

function randomKey(prefix = "HL") {
  const a = crypto.randomBytes(4).toString("hex").toUpperCase();
  const b = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `${prefix}-${a}-${b}`;
}

function verifyAdminKey(candidate) {
  if (!ADMIN_KEY_SHA256 || !/^[a-f0-9]{64}$/.test(ADMIN_KEY_SHA256)) {
    throw new Error("ADMIN_KEY_SHA256 chưa được cấu hình hợp lệ (64 ký tự hex).");
  }
  if (typeof candidate !== "string" || candidate.length < 8) return false;
  return timingEqual(sha256(candidate), ADMIN_KEY_SHA256);
}

function signAdminToken() {
  const payload = Buffer.from(
    JSON.stringify({ role: "admin", iat: Date.now(), exp: Date.now() + ADMIN_TOKEN_TTL_MS }),
    "utf8",
  ).toString("base64url");
  return `${payload}.${hmacHex(ADMIN_SESSION_SECRET, payload)}`;
}

function verifyAdminToken(token) {
  if (typeof token !== "string" || !token.includes(".")) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  if (!timingEqual(signature, hmacHex(ADMIN_SESSION_SECRET, payload))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.role !== "admin" || Date.now() > Number(data.exp)) return false;
    return true;
  } catch {
    return false;
  }
}

function adminFromRequest(req) {
  const header = String(req.headers.authorization || "");
  if (header.startsWith("Bearer ")) return verifyAdminToken(header.slice(7).trim());
  return false;
}

function adminIpAllowed(req) {
  if (!ADMIN_IP_ALLOWLIST.length) return true;
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = forwarded || req.ip || "";
  return ADMIN_IP_ALLOWLIST.includes(ip);
}

function sha256OfBuffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

module.exports = {
  ADMIN_IP_ALLOWLIST,
  ADMIN_KEY_SHA256,
  ADMIN_SESSION_SECRET,
  ADMIN_TOKEN_TTL_MS,
  CHUNK_COUNT,
  CLIENT_VERIFY_SALT,
  DEAD_CODE,
  KEY_PEPPER,
  MAX_FILE_BYTES,
  SESSION_TTL_MS,
  adminFromRequest,
  adminIpAllowed,
  hmacHex,
  hashHwid,
  hashUserKey,
  randomKey,
  randomToken,
  sha256,
  sha256OfBuffer,
  signAdminToken,
  timingEqual,
  verifyAdminKey,
};
