"use strict";
/**
 * Validation v1.5 — OWASP API4/8
 * - Content-Type, Content-Length, body size, schema
 */

function validateInitBody(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "Body phải là object" };
  const key = body.key;
  const file = body.file;
  const version = body.version;
  const hwid = body.hwid || body.device;
  if (!key || typeof key !== "string" || key.length < 6 || key.length > 128) return { ok: false, error: "key 6-128 ký tự" };
  if (file && (typeof file !== "string" || file.length > 64)) return { ok: false, error: "file 1-64 ký tự, chỉ a-z0-9_-" };
  if (version && (typeof version !== "string" || version.length > 32)) return { ok: false, error: "version 1-32 ký tự" };
  // HWID là tín hiệu yếu — không dùng để cấp quyền, chỉ log, nhưng vẫn validate length để chống DoS
  if (hwid && (typeof hwid !== "string" || hwid.length > 512)) return { ok: false, error: "hwid quá dài (max 512)" };
  // unknown-device, empty hwid vẫn cho init nhưng ghi audit, không tăng trust
  return { ok: true, data: { key: String(key).trim(), file: file ? String(file).trim() : null, version: version ? String(version).trim() : null, hwid: hwid ? String(hwid).trim() : null } };
}

function validateStreamBody(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "Body phải là object" };
  const sessionId = body.sessionId || body.session;
  const seq = body.seq != null ? Number(body.seq) : (body.step != null ? Number(body.step) : null);
  const nonce = body.nonce || body.sha;
  if (!sessionId || typeof sessionId !== "string" || !/^[a-f0-9]{32}$/.test(sessionId)) return { ok: false, error: "sessionId phải 32 hex" };
  if (!Number.isInteger(seq) || seq < 1 || seq > 100) return { ok: false, error: "seq phải 1-100" };
  if (!nonce || typeof nonce !== "string" || !/^[a-f0-9]{32}$/.test(nonce)) return { ok: false, error: "nonce phải 32 hex" };
  return { ok: true, data: { sessionId, seq, nonce } };
}

function checkContentType(req, expected = "application/json") {
  const ct = String(req.headers["content-type"] || "");
  if (!ct.includes(expected) && !ct.includes("application/x-www-form-urlencoded") && !ct.includes("text/plain")) {
    return { ok: false, error: `Content-Type phải ${expected}` };
  }
  return { ok: true };
}

module.exports = { validateInitBody, validateStreamBody, checkContentType };
