"use strict";

const crypto = require("crypto");

// secret-store resolve env → file bí mật; nó cũng set process.env.
const secrets = require("./secret-store");

const KEY_PEPPER = process.env.KEY_PEPPER;
const HWID_PEPPER = process.env.HWID_PEPPER;
const CLIENT_VERIFY_SALT = process.env.CLIENT_VERIFY_SALT;
const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET;
const ADMIN_KEY_SHA256 = (process.env.ADMIN_KEY_SHA256 || "").trim().toLowerCase();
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
    // Không throw ra client — chỉ log server, trả false để tránh leak cấu hình
    console.warn("[security] ADMIN_KEY_SHA256 chưa cấu hình hợp lệ — từ chối đăng nhập.");
    return false;
  }
  if (typeof candidate !== "string" || candidate.length < 8) return false;
  try {
    return timingEqual(sha256(candidate), ADMIN_KEY_SHA256);
  } catch {
    return false;
  }
}

function signAdminToken() {
  const jti = crypto.randomBytes(8).toString("hex");
  const payload = Buffer.from(
    JSON.stringify({ role: "admin", iat: Date.now(), exp: Date.now() + ADMIN_TOKEN_TTL_MS, jti }),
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
    if (!data.jti || typeof data.jti !== "string") return false;
    // iat không bắt buộc nhưng nếu có phải là số hợp lệ
    if (data.iat && Date.now() + 60000 < Number(data.iat)) return false; // chống token tương lai
    return true;
  } catch {
    return false;
  }
}

function adminFromRequest(req) {
  const header = String(req.headers.authorization || "");
  if (header.startsWith("Bearer ")) return verifyAdminToken(header.slice(7).trim());
  // Hỗ trợ cookie fallback nếu frontend gửi qua cookie (tuỳ chọn)
  const cookie = String(req.headers.cookie || "");
  const m = cookie.match(/admin_token=([^;]+)/);
  if (m) return verifyAdminToken(decodeURIComponent(m[1].trim()));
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
  SECRET_STATUS: secrets.describe(),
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
  verifyAdminToken,
};
