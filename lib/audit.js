"use strict";
/**
 * Audit log đã redact — v1.5
 * Không log raw key, HMAC secret, full token, body vượt size.
 * Dùng cho kiểm toán P0/P1.
 */
const store = require("./store");

function redactLicenseId(id) {
  if (!id) return "unknown";
  return String(id).slice(0, 8) + "...";
}
function redactSessionId(id) {
  if (!id) return "none";
  return String(id).slice(0, 8) + "...";
}
function redactKey(key) {
  if (!key || typeof key !== "string") return "none";
  const s = key.trim();
  if (s.length < 6) return "***";
  return `${s.slice(0, 3)}***${s.slice(-2)}`;
}

function auditLicense(event, meta = {}) {
  // meta có thể chứa licenseId, sessionId, file, version, ip, result
  const safe = {
    file: meta.file ? String(meta.file).slice(0, 64) : undefined,
    version: meta.version ? String(meta.version).slice(0, 32) : undefined,
    licenseId: meta.licenseId ? redactLicenseId(meta.licenseId) : undefined,
    sessionId: meta.sessionId ? redactSessionId(meta.sessionId) : undefined,
    seq: typeof meta.seq === "number" ? meta.seq : undefined,
    result: meta.result ? String(meta.result).slice(0, 80) : undefined,
    ip: meta.ip ? String(meta.ip).slice(0, 45) : undefined,
  };
  // xóa undefined
  Object.keys(safe).forEach(k => safe[k] === undefined && delete safe[k]);
  store.audit(meta.actor || "api", event, JSON.stringify(safe).slice(0, 240));
  // console log cũng redact
  console.log(`[audit] ${event} ${JSON.stringify(safe)}`);
}

module.exports = { auditLicense, redactLicenseId, redactSessionId, redactKey };
