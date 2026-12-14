"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const store = require("./store");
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

const CLIENT_DIR = path.join(__dirname, "..", "client");
const ROLLING_SECRET = sha256(`hashlab-rolling:${KEY_PEPPER}`);
const PERCENT_STEPS = [6, 14, 28, 36, 69, 70, 100];

/** @type {Map<string, object>} */
const sessions = new Map();

function percentages() {
  if (CHUNK_COUNT === PERCENT_STEPS.length) return PERCENT_STEPS;
  const result = [];
  for (let index = 1; index <= CHUNK_COUNT; index += 1) {
    result.push(Math.round((index / CHUNK_COUNT) * 100));
  }
  result[result.length - 1] = 100;
  return result;
}

const STEPS = percentages();

function parseBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body || "");
  const params = new URLSearchParams(raw);
  const output = {};
  for (const [key, value] of params.entries()) output[key] = value;
  return output;
}

/**
 * Payload có thể khai báo mốc bằng `--@@CHUNK 14`. Cách này an toàn hơn
 * chia theo số dòng vì mỗi đoạn là một khối Lua hoàn chỉnh, không bị cắt
 * giữa một câu lệnh hoặc khối if/function.
 */
function splitMarkedChunks(source) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let current = null;

  for (const line of lines) {
    const marker = line.match(/^--@@CHUNK\s+(\d{1,3})\s*$/);
    if (marker) {
      if (current) sections.push(current);
      current = { percent: Math.min(100, Math.max(1, Number(marker[1]))), lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) sections.push(current);

  return sections
    .map((section) => ({
      percent: section.percent,
      code: section.lines.join("\n").trim(),
    }))
    .filter((section) => section.code.length > 0);
}

function splitIntoChunks(source, count) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const total = Math.max(1, lines.length);
  const size = Math.ceil(total / count);
  const chunks = [];
  for (let index = 0; index < count; index += 1) {
    const part = lines.slice(index * size, (index + 1) * size).join("\n").trimEnd();
    chunks.push(part || `-- hashLab: chunk ${index + 1} rỗng`);
  }
  return chunks;
}

function deadCode() {
  if (!DEAD_CODE) return "";
  const name = `_0x${crypto.randomBytes(3).toString("hex")}`;
  const value = crypto.randomInt(1000, 9000);
  const noise = crypto.randomBytes(6).toString("hex");
  return `local ${name} = ${value}\nif ${name} == ${value + 1} then print("${noise}") end\n`;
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
  if (!hwid || typeof hwid !== "string") {
    return { status: 400, error: "Thiếu HWID thiết bị." };
  }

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

  const sessionId = crypto.randomBytes(16).toString("hex");
  const nonce = crypto.randomBytes(12).toString("hex");
  const dynamicSha = sha256(`${sessionId}|${nonce}|0|${ROLLING_SECRET}`);

  const marked = splitMarkedChunks(source);
  const useMarkers = marked.length >= 2;
  const chunks = useMarkers ? marked.map((section) => section.code) : splitIntoChunks(source, STEPS.length);
  const steps = useMarkers ? marked.map((section) => section.percent) : STEPS;

  const session = {
    id: sessionId,
    nonce,
    keyHash: record.hash,
    keyId: record.id,
    file: chosen,
    chunks,
    steps,
    step: 0,
    dynamicSha,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(sessionId, session);

  store.audit(`key:${record.id}`, "init.ok", `file=${chosen} devices=${record.devices.length}`);
  return {
    status: 200,
    session,
    file: chosen,
    steps: steps.length,
    markers: useMarkers,
    interval: 40,
    expiresIn: SESSION_TTL_MS,
  };
}

function streamChunk({ session: sessionId, sha, key }) {
  if (!sessionId || !sha || !key) return { status: 400, error: "Thiếu session, sha hoặc key." };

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
  if (!timingEqual(hashUserKey(key), session.keyHash)) {
    sessions.delete(session.id);
    return { status: 403, error: "Key không khớp với phiên." };
  }

  const index = session.step;
  const percent = session.steps[index];
  const chunk = `${deadCode()}${session.chunks[index]}\n${deadCode()}`;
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
  const allowed = new Set(["loader.lua", "sha256.lua", "protected_env.lua", "bootstrap.lua"]);
  if (!allowed.has(name)) return null;
  return fs.readFileSync(path.join(CLIENT_DIR, name), "utf8");
}

/** Escape a value before injecting it into a double-quoted Lua string. */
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
  const boot = fs.readFileSync(path.join(CLIENT_DIR, "bootstrap.lua"), "utf8");
  const defaultFile = store.getDb().settings.defaultFile || "example";
  return (
    `--[[  HashLab loader · bootstrap được tạo tự động bởi server\n` +
    `      API: ${luaString(baseUrl)}\n      file: ${luaString(defaultFile)}\n      Không lưu key trong file này.  ]]\n\n` +
    sha +
    "\n\n" +
    env +
    "\n\n" +
    boot
      .replaceAll("__API_BASE__", luaString(baseUrl))
      .replaceAll("__ENTRY_FILE__", luaString(defaultFile))
      .replaceAll("__CLIENT_SALT__", luaString(CLIENT_VERIFY_SALT))
  );
}

function cleanupSessions() {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now > session.expiresAt) sessions.delete(id);
  }
}

setInterval(cleanupSessions, 15000).unref();

module.exports = {
  STEPS,
  buildBootstrap,
  initSession,
  parseBody,
  readClientFile,
  streamChunk,
  sessions,
};
