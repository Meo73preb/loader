"use strict";

const fs = require("fs");
const path = require("path");
const { randomKey, randomToken, sha256OfBuffer } = require("./security");

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const PAYLOAD_DIR = path.resolve(process.env.PAYLOAD_DIR || path.join(ROOT, "payloads"));
const DB_FILE = path.join(DATA_DIR, "db.json");
const AUDIT_LIMIT = 500;
const USE_POSTGRES = Boolean(process.env.DATABASE_URL);
let db = null;
let pool = null;
let pgModule = null;

const emptyDb = () => ({
  schema: 2,
  createdAt: new Date().toISOString(),
  settings: { defaultFile: process.env.DEFAULT_FILE || "example" },
  keys: [], files: [], payloads: {}, audit: [], sessions: {},
});

function pgPool() {
  if (!USE_POSTGRES) return null;
  if (!pool) {
    pgModule = require("pg");
    pool = new pgModule.Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000 });
  }
  return pool;
}

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PAYLOAD_DIR, { recursive: true });
}

function normalize(parsed) {
  const base = emptyDb();
  const normalized = { ...base, ...(parsed || {}) };
  normalized.schema = 2;
  normalized.settings = { ...base.settings, ...(parsed?.settings || {}) };
  for (const key of ["keys", "files", "audit"]) if (!Array.isArray(normalized[key])) normalized[key] = [];
  if (!normalized.payloads || typeof normalized.payloads !== "object" || Array.isArray(normalized.payloads)) normalized.payloads = {};
  if (!normalized.sessions || typeof normalized.sessions !== "object" || Array.isArray(normalized.sessions)) normalized.sessions = {};
  return normalized;
}

function seedPackagedPayloads(state) {
  // Payloads must live in Postgres on serverless; /tmp and the deployment bundle are not writable storage.
  let names = [];
  try { names = fs.readdirSync(PAYLOAD_DIR).filter((n) => n.endsWith(".lua") && !n.startsWith(".")); } catch { /* serverless bundle may not include a writable payload folder */ }
  for (const filename of names) {
    const name = filename.replace(/\.lua$/, "");
    if (state.payloads[name] !== undefined) continue;
    const content = fs.readFileSync(path.join(PAYLOAD_DIR, filename), "utf8");
    state.payloads[name] = content;
    state.files.push({ name, size: Buffer.byteLength(content), sha256: sha256OfBuffer(Buffer.from(content)), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  }
  if (!state.files.some((f) => f.name === state.settings.defaultFile)) state.settings.defaultFile = state.files[0]?.name || "example";
}

async function connectState(client, lock = false) {
  const result = await client.query(`SELECT data FROM hashlab_state WHERE id = 1${lock ? " FOR UPDATE" : ""}`);
  if (!result.rows.length) return emptyDb();
  return normalize(result.rows[0].data);
}

async function load() {
  if (USE_POSTGRES) {
    const p = pgPool();
    await p.query(`CREATE TABLE IF NOT EXISTS hashlab_state (id smallint PRIMARY KEY CHECK (id = 1), data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`);
    await p.query(`CREATE TABLE IF NOT EXISTS hashlab_rate_limits (bucket_key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL)`);
    const client = await p.connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO hashlab_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING", [JSON.stringify(emptyDb())]);
      const state = await connectState(client, true);
      seedPackagedPayloads(state);
      await client.query("UPDATE hashlab_state SET data = $1::jsonb, updated_at = now() WHERE id = 1", [JSON.stringify(state)]);
      await client.query("COMMIT");
      db = state;
      return db;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }

  ensureDirs();
  if (fs.existsSync(DB_FILE)) {
    try { db = normalize(JSON.parse(fs.readFileSync(DB_FILE, "utf8"))); }
    catch (error) {
      fs.copyFileSync(DB_FILE, `${DB_FILE}.corrupt-${Date.now()}`);
      console.error(`[store] db.json invalid; created a fresh store: ${error.message}`);
      db = emptyDb();
    }
  } else db = emptyDb();
  seedPackagedPayloads(db);
  persistLocal();
  return db;
}

function persistLocal() {
  ensureDirs();
  const temporary = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(temporary, DB_FILE);
}


function createRateLimitStore(namespace) {
  if (!USE_POSTGRES) return undefined;
  const crypto = require("crypto");
  let windowMs = 60000;
  const hashedKey = (key) => crypto.createHash("sha256").update(`${namespace}:${key}`).digest("hex");
  return {
    async init(options) { windowMs = options.windowMs; },
    async increment(key) {
      const id = hashedKey(key);
      const result = await pgPool().query(`
        INSERT INTO hashlab_rate_limits (bucket_key, hits, expires_at)
        VALUES ($1, 1, now() + ($2::text || ' milliseconds')::interval)
        ON CONFLICT (bucket_key) DO UPDATE SET
          hits = CASE WHEN hashlab_rate_limits.expires_at <= now() THEN 1 ELSE hashlab_rate_limits.hits + 1 END,
          expires_at = CASE WHEN hashlab_rate_limits.expires_at <= now() THEN now() + ($2::text || ' milliseconds')::interval ELSE hashlab_rate_limits.expires_at END
        RETURNING hits, expires_at`, [id, windowMs]);
      if (Math.random() < 0.01) pgPool().query("DELETE FROM hashlab_rate_limits WHERE expires_at < now()").catch(() => {});
      return { totalHits: Number(result.rows[0].hits), resetTime: new Date(result.rows[0].expires_at) };
    },
    async decrement(key) {
      await pgPool().query("UPDATE hashlab_rate_limits SET hits = GREATEST(0, hits - 1) WHERE bucket_key = $1", [hashedKey(key)]);
    },
    async resetKey(key) { await pgPool().query("DELETE FROM hashlab_rate_limits WHERE bucket_key = $1", [hashedKey(key)]); },
  };
}

async function readState() {
  if (!db) await load();
  if (!USE_POSTGRES) return db;
  const result = await pgPool().query("SELECT data FROM hashlab_state WHERE id = 1");
  return result.rows.length ? normalize(result.rows[0].data) : normalize(db);
}

function pruneExpiredSessions(state) {
  const now = Date.now();
  for (const [id, session] of Object.entries(state.sessions)) {
    if (!session || Number(session.expiresAt) <= now) delete state.sessions[id];
  }
}

async function mutate(fn) {
  if (!db) await load();
  if (!USE_POSTGRES) {
    pruneExpiredSessions(db);
    const value = await fn(db);
    persistLocal();
    return value;
  }
  const client = await pgPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO hashlab_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING", [JSON.stringify(emptyDb())]);
    const state = await connectState(client, true);
    pruneExpiredSessions(state);
    const value = await fn(state);
    await client.query("UPDATE hashlab_state SET data = $1::jsonb, updated_at = now() WHERE id = 1", [JSON.stringify(state)]);
    await client.query("COMMIT");
    db = state;
    return value;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

async function getDb() { return readState(); }
async function audit(actor, action, detail = "") {
  return mutate((state) => {
    state.audit.unshift({ at: new Date().toISOString(), actor: String(actor || "system").slice(0, 60), action: String(action).slice(0, 60), detail: String(detail).slice(0, 240), id: randomToken(4) });
    if (state.audit.length > AUDIT_LIMIT) state.audit.length = AUDIT_LIMIT;
  });
}

async function createKey({ label, key, maxDevices = 1, expiresAt = null, prefix = "HL" }) {
  const plaintext = ((key && String(key).trim()) || randomKey(prefix)).replace(/\s+/g, "");
  if (plaintext.length < 16 || plaintext.length > 128) throw new Error(plaintext.length < 16 ? "Key tuỳ chỉnh phải có ít nhất 16 ký tự; để trống để tạo key ngẫu nhiên mạnh." : "Key quá dài (tối đa 128 ký tự).");
  const keyHash = require("./security").hashUserKey(plaintext);
  return mutate((state) => {
    if (state.keys.some((entry) => entry.hash === keyHash)) throw new Error("Key này đã tồn tại.");
    const record = { id: randomToken(6), label: String(label || "Chưa đặt tên").slice(0, 80), hash: keyHash, hint: `••••…${plaintext.slice(-3)}`, createdAt: new Date().toISOString(), expiresAt: expiresAt || null, banned: false, maxDevices: Math.max(1, Math.min(20, Number(maxDevices) || 1)), devices: [], lastUsedAt: null, uses: 0 };
    state.keys.push(record);
    return { record, plaintext };
  });
}

async function findKeyByHash(hash) { const state = await readState(); return state.keys.find((entry) => entry.hash === hash) || null; }
async function banKey(id, banned) { return mutate((state) => { const record = state.keys.find((entry) => entry.id === id); if (!record) return null; record.banned = Boolean(banned); record.updatedAt = new Date().toISOString(); return record; }); }
async function deleteKey(id) { return mutate((state) => { const count = state.keys.length; state.keys = state.keys.filter((entry) => entry.id !== id); return state.keys.length !== count; }); }
async function resetDevices(id) { return mutate((state) => { const record = state.keys.find((entry) => entry.id === id); if (!record) return null; record.devices = []; return record; }); }
function keyIsUsable(record) {
  if (!record) return "Key không tồn tại. Hãy tạo key trong Admin hoặc kiểm tra lại key đã dán.";
  if (record.banned) return "Key đã bị khoá (ban) trong Admin.";
  if (record.expiresAt && Date.now() > new Date(record.expiresAt).getTime()) return "Key đã hết hạn.";
  return null;
}
async function bindDevice(recordId, hwidHash) {
  return mutate((state) => {
    const record = state.keys.find((entry) => entry.id === recordId);
    if (!record || record.banned || (record.expiresAt && Date.now() > new Date(record.expiresAt).getTime())) return "Key không còn hiệu lực.";
    if (!record.devices.includes(hwidHash)) {
      if (record.devices.length >= record.maxDevices) return "Key đã đạt giới hạn số thiết bị.";
      record.devices.push(hwidHash);
    }
    record.lastUsedAt = new Date().toISOString(); record.uses = Number(record.uses || 0) + 1;
    return null;
  });
}
function sanitizeName(value) {
  const name = String(value || "").trim().toLowerCase().replace(/\.lua$/, "").replace(/[^a-z0-9_-]/g, "-").replace(/-{2,}/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, 48);
  return name || null;
}
function payloadPath(name) {
  const safe = sanitizeName(name); if (!safe) throw new Error("Tên file không hợp lệ.");
  const resolved = path.resolve(PAYLOAD_DIR, `${safe}.lua`);
  if (!resolved.startsWith(path.resolve(PAYLOAD_DIR) + path.sep)) throw new Error("Đường dẫn file không hợp lệ.");
  return { name: safe, path: resolved };
}
async function saveFile(name, content) {
  const safe = sanitizeName(name); if (!safe) throw new Error("Tên file không hợp lệ.");
  const text = String(content); const buffer = Buffer.from(text, "utf8");
  return mutate((state) => {
    const existing = state.files.find((entry) => entry.name === safe);
    const meta = { name: safe, size: buffer.length, sha256: sha256OfBuffer(buffer), updatedAt: new Date().toISOString(), createdAt: existing?.createdAt || new Date().toISOString() };
    state.payloads[safe] = text;
    if (existing) Object.assign(existing, meta); else state.files.push(meta);
    return meta;
  });
}
async function readFile(name) { const safe = sanitizeName(name); if (!safe) throw new Error("Tên file không hợp lệ."); const state = await readState(); return typeof state.payloads[safe] === "string" ? state.payloads[safe] : null; }
async function deleteFile(name) { const safe = sanitizeName(name); if (!safe) throw new Error("Tên file không hợp lệ."); if (safe === "example") throw new Error("Không thể xoá payload mẫu."); return mutate((state) => { const before = state.files.length; state.files = state.files.filter((entry) => entry.name !== safe); if (state.files.length === before) return false; delete state.payloads[safe]; if (state.settings.defaultFile === safe) state.settings.defaultFile = state.files[0]?.name || "example"; return true; }); }
async function setDefaultFile(name) { const safe = sanitizeName(name); return mutate((state) => { if (!state.files.some((entry) => entry.name === safe)) throw new Error("File không tồn tại."); state.settings.defaultFile = safe; return safe; }); }
async function stats() { const state = await readState(); const now = Date.now(); return { keys: { total: state.keys.length, banned: state.keys.filter((entry) => entry.banned).length, expired: state.keys.filter((entry) => entry.expiresAt && now > new Date(entry.expiresAt).getTime()).length, active: state.keys.filter((entry) => !entry.banned && (!entry.expiresAt || now <= new Date(entry.expiresAt).getTime())).length }, files: state.files.length, defaultFile: state.settings.defaultFile, auditEntries: state.audit.length }; }
async function createSession(session) { return mutate((state) => { state.sessions[session.id] = session; }); }
async function getSession(id) { const state = await readState(); return state.sessions[id] || null; }
async function updateSession(id, expectedSha, updater) {
  return mutate((state) => {
    const session = state.sessions[id];
    if (!session || session.dynamicSha !== expectedSha) return { ok: false, session: null };
    const result = updater(session);
    if (result.delete) delete state.sessions[id];
    else state.sessions[id] = result.session || session;
    return { ok: true, value: result.value, session: state.sessions[id] || null };
  });
}
async function deleteSession(id) { return mutate((state) => { delete state.sessions[id]; }); }
async function getSessionCount() { const state = await readState(); return Object.keys(state.sessions).length; }

module.exports = { DATA_DIR, PAYLOAD_DIR, createRateLimitStore, audit, banKey, bindDevice, createKey, createSession, deleteFile, deleteKey, deleteSession, findKeyByHash, getDb, getSession, getSessionCount, keyIsUsable, load, readFile, resetDevices, saveFile, sanitizeName, setDefaultFile, stats, updateSession, USE_POSTGRES };
