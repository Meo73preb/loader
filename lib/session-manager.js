"use strict";
/**
 * Session Manager v1.5 — P0
 * Luồng: init → cấp session → stream chunk → hết hạn/thu hồi
 * Đáp ứng yêu cầu 1,3,5 trong kế hoạch.
 *
 * Lưu ý Render Free: session/nonce/revoke KHÔNG thể chỉ ở RAM/filesystem local.
 * Module này dùng store abstraction: mặc định là file db.json (sẽ mất khi idle/restart),
 * nhưng nếu có DATABASE_URL sẽ dùng Postgres ngoài. Trong docs đã ghi rõ Free chỉ để thử.
 */

const crypto = require("crypto");
const store = require("./store");
const { isFileAllowed } = require("./allowlist");
const { auditLicense } = require("./audit");
const { signChunk } = require("./signature");
const { sha256 } = require("./security");

// Cấu hình P0 — có thể chỉnh qua env
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 180000); // 3 phút sliding
const SESSION_ABSOLUTE_TTL_MS = Number(process.env.SESSION_ABSOLUTE_TTL_MS || 600000); // 10 phút tuyệt đối
const MAX_CHUNKS_PER_SESSION = Number(process.env.MAX_CHUNKS_PER_SESSION || 50);
const MAX_BYTES_PER_SESSION = Number(process.env.MAX_BYTES_PER_SESSION || 5 * 1024 * 1024);
const MAX_CONCURRENT_STREAMS_PER_SESSION = 1; // P0: 1 luồng duy nhất
const RATE_INIT_PER_LICENSE = { windowMs: 10*60*1000, max: 5 }; // 5 init /10p/license
const RATE_INIT_PER_IP = { windowMs: 10*60*1000, max: 20 };

// In-memory cho nonce queue; sẽ persist vào store nếu cần survive (nhưng Free sẽ mất)
const sessions = new Map(); // sessionId -> session

function random128Hex() {
  return crypto.randomBytes(16).toString("hex"); // 128-bit
}
function randomNonce() {
  return crypto.randomBytes(16).toString("hex");
}

// Quota đơn giản — in-memory, có thể thay bằng DB
const initCounters = new Map(); // key: licenseId or ip -> {count, resetAt}
function checkQuota(key, cfg) {
  const now = Date.now();
  let entry = initCounters.get(key);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + cfg.windowMs };
    initCounters.set(key, entry);
  }
  if (entry.count >= cfg.max) return false;
  entry.count++;
  return true;
}

// Tạo session mới — yêu cầu license đã validate, file+version đã allowlist
function createSession({ license, file, version, ip, idempotencyKey }) {
  // Idempotency: nếu client retry init cùng key+file+version+clientNonce trong 60s, trả session cũ
  if (idempotencyKey) {
    for (const s of sessions.values()) {
      if (s.idempotencyKey === idempotencyKey && Date.now() < s.expiresAt) {
        return { reused: true, session: s };
      }
    }
  }

  // Quota
  if (!checkQuota(`lic:${license.id}`, RATE_INIT_PER_LICENSE)) {
    return { error: "Quota license: quá nhiều init (5/10 phút)", status: 429 };
  }
  if (ip && !checkQuota(`ip:${ip}`, RATE_INIT_PER_IP)) {
    return { error: "Quota IP: quá nhiều init (20/10 phút)", status: 429 };
  }

  // Allowlist scope
  const allow = isFileAllowed(file, version);
  if (!allow.ok) return { error: allow.reason, status: 403 };

  const source = store.readFile(file);
  if (!source) return { error: `File '${file}' chưa có payload trên server`, status: 404 };

  // Chia chunk — dùng lua-tools planChunks (giữ nguyên an toàn)
  const { planChunks } = require("./lua-tools");
  const MAX_CHUNK_BYTES = 256 * 1024;
  if (Buffer.byteLength(source, "utf8") > MAX_BYTES_PER_SESSION) {
    return { error: `payload vượt maxBytes ${MAX_BYTES_PER_SESSION}`, status: 413 };
  }
  const plan = planChunks(source, Math.min(12, Math.max(3, Number(process.env.CHUNK_COUNT || 7))));
  if (!plan.chunks.length) return { error: "Payload rỗng", status: 503 };
  if (plan.chunks.length > MAX_CHUNKS_PER_SESSION) {
    return { error: `Số chunk ${plan.chunks.length} vượt max ${MAX_CHUNKS_PER_SESSION}`, status: 413 };
  }

  const sessionId = random128Hex();
  const now = Date.now();
  const session = {
    id: sessionId,
    licenseId: license.id,
    file,
    version,
    idempotencyKey: idempotencyKey || null,
    createdAt: now,
    absoluteExp: now + SESSION_ABSOLUTE_TTL_MS,
    expiresAt: now + SESSION_TTL_MS,
    expectedSeq: 1,
    totalChunks: plan.chunks.length,
    chunks: plan.chunks.map(c => c.code),
    percents: plan.chunks.map(c => c.percent),
    // Nonce queue một lần — mỗi seq có 1 nonce 128-bit
    nonces: Array.from({ length: plan.chunks.length }, () => randomNonce()),
    usedNonces: new Set(),
    activeStreams: 0,
    revoked: false,
  };
  sessions.set(sessionId, session);

  auditLicense("session.create", { actor: `lic:${license.id}`, licenseId: license.id, file, version, sessionId, ip, result: "created" });

  return {
    session,
    // trả cho client: chỉ nonce đầu tiên + sessionId, không lộ toàn queue
    clientView: {
      sessionId,
      ttl: SESSION_TTL_MS,
      total: plan.chunks.length,
      firstSeq: 1,
      firstNonce: session.nonces[0],
      file,
      version,
    }
  };
}

// Atomic consume: kiểm thứ tự + nonce một lần
function consumeStream({ sessionId, seq, nonce, ip }) {
  const session = sessions.get(String(sessionId));
  if (!session) return { error: "session_not_found hoặc đã hết hạn", status: 401 };
  const now = Date.now();
  if (session.revoked) return { error: "session_revoked", status: 403 };
  if (now > session.absoluteExp || now > session.expiresAt) {
    sessions.delete(session.id);
    auditLicense("session.expired", { licenseId: session.licenseId, sessionId, ip, result: "expired" });
    return { error: "session_expired", status: 401 };
  }
  // Check revoke từ store (license đã bị thu hồi)
  if (store.isRevoked && store.isRevoked(session.licenseId)) {
    sessions.delete(session.id);
    return { error: "license_revoked", status: 401 };
  }

  if (typeof seq !== "number" || seq < 1 || seq > session.totalChunks) {
    return { error: `wrong_sequence expected ${session.expectedSeq}`, status: 409, expectedSeq: session.expectedSeq };
  }
  if (seq !== session.expectedSeq) {
    return { error: `wrong_sequence expected ${session.expectedSeq}`, status: 409, expectedSeq: session.expectedSeq };
  }
  const expectedNonce = session.nonces[seq - 1];
  if (!nonce || nonce !== expectedNonce) {
    // Replay hoặc sai nonce
    auditLicense("stream.replay_detected", { licenseId: session.licenseId, sessionId, seq, ip, result: "replay" });
    return { error: "replay_detected hoặc nonce sai", status: 409, expectedSeq: session.expectedSeq };
  }
  if (session.usedNonces.has(nonce)) {
    return { error: "replay_detected nonce đã dùng", status: 409, expectedSeq: session.expectedSeq };
  }
  // Atomic mark used — trong single instance Node thì Map + Set là atomic; nếu multi-instance cần DB transaction
  if (session.activeStreams >= MAX_CONCURRENT_STREAMS_PER_SESSION) {
    return { error: "concurrent_stream Không cho phép 2 stream cùng session", status: 409 };
  }
  session.activeStreams++;
  try {
    // Đánh dấu đã dùng
    session.usedNonces.add(nonce);
    session.expectedSeq = seq + 1;
    // Sliding TTL
    session.expiresAt = now + SESSION_TTL_MS;

    // Lấy chunk
    const chunk = session.chunks[seq - 1];
    const percent = session.percents[seq - 1];
    // Chữ ký toàn vẹn — private key chỉ server (lib/signature.js)
    const legacySha = sha256(`${sessionId}|${nonce}|${percent}|${session.nonces[seq] || ""}`);
    const { sig, algo } = signChunk({ chunk, percent, sessionId, dynamicSha: nonce });

    const done = seq === session.totalChunks;
    let nextNonce = null, nextSeq = null;
    if (!done) {
      nextSeq = seq + 1;
      nextNonce = session.nonces[nextSeq - 1];
    } else {
      // Hết session — xóa
      sessions.delete(session.id);
      auditLicense("session.completed", { licenseId: session.licenseId, sessionId, ip, result: "done" });
    }

    return {
      chunk, percent, sig, algo,
      done,
      nextSeq, nextNonce,
      file: session.file, version: session.version,
      seq, total: session.totalChunks,
    };
  } finally {
    session.activeStreams = Math.max(0, session.activeStreams - 1);
  }
}

function revokeSessionsByLicense(licenseId) {
  let count = 0;
  for (const [id, s] of sessions.entries()) {
    if (s.licenseId === licenseId) {
      s.revoked = true;
      sessions.delete(id);
      count++;
    }
  }
  return count;
}

function getSessionCount() { return sessions.size; }

function cleanupExpired() {
  const now = Date.now();
  for (const [id, s] of sessions.entries()) {
    if (now > s.expiresAt || now > s.absoluteExp || s.revoked) {
      sessions.delete(id);
    }
  }
}
setInterval(cleanupExpired, 15000).unref();

module.exports = { createSession, consumeStream, revokeSessionsByLicense, getSessionCount, sessions };
