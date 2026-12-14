"use strict";

const fs = require("fs");
const path = require("path");
const { randomKey, randomToken, sha256OfBuffer } = require("./security");

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const PAYLOAD_DIR = path.resolve(process.env.PAYLOAD_DIR || path.join(ROOT, "payloads"));
const DB_FILE = path.join(DATA_DIR, "db.json");
const AUDIT_LIMIT = 500;

const emptyDb = () => ({
  schema: 1,
  createdAt: new Date().toISOString(),
  settings: { defaultFile: process.env.DEFAULT_FILE || "example" },
  keys: [],
  files: [],
  audit: [],
});

let db = emptyDb();

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PAYLOAD_DIR, { recursive: true });
}

function persist() {
  ensureDirs();
  const temporary = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(temporary, DB_FILE);
}

function load() {
  ensureDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
      db = { ...emptyDb(), ...parsed };
      db.settings = { ...emptyDb().settings, ...(parsed.settings || {}) };
      if (!Array.isArray(db.keys)) db.keys = [];
      if (!Array.isArray(db.files)) db.files = [];
      if (!Array.isArray(db.audit)) db.audit = [];
    } catch (error) {
      const backup = `${DB_FILE}.corrupt-${Date.now()}`;
      fs.copyFileSync(DB_FILE, backup);
      console.error(`[store] db.json lỗi, đã sao lưu tại ${backup}. Khởi tạo db rỗng.`);
      db = emptyDb();
      persist();
    }
  } else {
    persist();
  }

  // Đồng bộ metadata file payload hiện có trên đĩa.
  const names = fs
    .readdirSync(PAYLOAD_DIR)
    .filter((name) => name.endsWith(".lua") && !name.startsWith("."));
  for (const filename of names) {
    const name = filename.replace(/\.lua$/, "");
    if (db.files.some((entry) => entry.name === name)) continue;
    const buffer = fs.readFileSync(path.join(PAYLOAD_DIR, filename));
    db.files.push({
      name,
      size: buffer.length,
      sha256: sha256OfBuffer(buffer),
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
  }
  if (!db.files.find((entry) => entry.name === db.settings.defaultFile)) {
    db.settings.defaultFile = db.files[0]?.name || "example";
  }
  persist();
  return db;
}

function getDb() {
  return db;
}

function audit(actor, action, detail = "") {
  db.audit.unshift({
    at: new Date().toISOString(),
    actor: String(actor || "system").slice(0, 60),
    action: String(action).slice(0, 60),
    detail: String(detail).slice(0, 240),
    id: randomToken(4),
  });
  if (db.audit.length > AUDIT_LIMIT) db.audit.length = AUDIT_LIMIT;
  persist();
}

function createKey({ label, key, maxDevices = 1, expiresAt = null, prefix = "HL" }) {
  const plaintext = ((key && String(key).trim()) || randomKey(prefix)).replace(/\s+/g, "");
  if (plaintext.length < 6) throw new Error("Key phải có ít nhất 6 ký tự.");
  if (plaintext.length > 128) throw new Error("Key quá dài (tối đa 128 ký tự).");
  const keyHash = require("./security").hashUserKey(plaintext);
  if (db.keys.some((entry) => entry.hash === keyHash)) {
    throw new Error("Key này đã tồn tại.");
  }
  const record = {
    id: randomToken(6),
    label: String(label || "Chưa đặt tên").slice(0, 80),
    hash: keyHash,
    hint: `${plaintext.slice(0, 5)}…${plaintext.slice(-3)}`,
    createdAt: new Date().toISOString(),
    expiresAt: expiresAt || null,
    banned: false,
    maxDevices: Math.max(1, Math.min(20, Number(maxDevices) || 1)),
    devices: [],
    lastUsedAt: null,
    uses: 0,
  };
  db.keys.push(record);
  persist();
  return { record, plaintext };
}

function findKeyByHash(hash) {
  return db.keys.find((entry) => entry.hash === hash) || null;
}

function banKey(id, banned) {
  const record = db.keys.find((entry) => entry.id === id);
  if (!record) return null;
  record.banned = Boolean(banned);
  record.updatedAt = new Date().toISOString();
  persist();
  return record;
}

function deleteKey(id) {
  const before = db.keys.length;
  db.keys = db.keys.filter((entry) => entry.id !== id);
  if (db.keys.length === before) return false;
  persist();
  return true;
}

function resetDevices(id) {
  const record = db.keys.find((entry) => entry.id === id);
  if (!record) return null;
  record.devices = [];
  persist();
  return record;
}

function keyIsUsable(record) {
  if (!record) return "Key không tồn tại. Hãy tạo key trong Admin hoặc kiểm tra lại key đã dán.";
  if (record.banned) return "Key đã bị khoá (ban) trong Admin.";
  if (record.expiresAt && Date.now() > new Date(record.expiresAt).getTime()) {
    return "Key đã hết hạn.";
  }
  return null;
}

function bindDevice(record, hwidHash) {
  if (!record.devices.includes(hwidHash)) {
    if (record.devices.length >= record.maxDevices) {
      return "Key đã đạt giới hạn số thiết bị.";
    }
    record.devices.push(hwidHash);
  }
  record.lastUsedAt = new Date().toISOString();
  record.uses = Number(record.uses || 0) + 1;
  persist();
  return null;
}

function sanitizeName(value) {
  const name = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\.lua$/, "")
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 48);
  return name || null;
}

function payloadPath(name) {
  const safe = sanitizeName(name);
  if (!safe) throw new Error("Tên file không hợp lệ.");
  const resolved = path.resolve(PAYLOAD_DIR, `${safe}.lua`);
  if (!resolved.startsWith(path.resolve(PAYLOAD_DIR) + path.sep)) {
    throw new Error("Đường dẫn file không hợp lệ.");
  }
  return { name: safe, path: resolved };
}

function saveFile(name, content) {
  const target = payloadPath(name);
  const buffer = Buffer.from(content, "utf8");
  fs.writeFileSync(target.path, buffer, { mode: 0o600 });
  const existing = db.files.find((entry) => entry.name === target.name);
  const meta = {
    name: target.name,
    size: buffer.length,
    sha256: sha256OfBuffer(buffer),
    updatedAt: new Date().toISOString(),
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
  if (existing) Object.assign(existing, meta);
  else db.files.push(meta);
  persist();
  return meta;
}

function readFile(name) {
  const target = payloadPath(name);
  if (!fs.existsSync(target.path)) return null;
  return fs.readFileSync(target.path, "utf8");
}

function deleteFile(name) {
  const target = payloadPath(name);
  if (name === "example") throw new Error("Không thể xoá payload mẫu.");
  if (fs.existsSync(target.path)) fs.unlinkSync(target.path);
  const before = db.files.length;
  db.files = db.files.filter((entry) => entry.name !== target.name);
  if (before === db.files.length) return false;
  if (db.settings.defaultFile === target.name) {
    db.settings.defaultFile = db.files[0]?.name || "example";
  }
  persist();
  return true;
}

function setDefaultFile(name) {
  const safe = sanitizeName(name);
  if (!db.files.some((entry) => entry.name === safe)) throw new Error("File không tồn tại.");
  db.settings.defaultFile = safe;
  persist();
  return safe;
}

function stats() {
  const now = Date.now();
  return {
    keys: {
      total: db.keys.length,
      banned: db.keys.filter((entry) => entry.banned).length,
      expired: db.keys.filter(
        (entry) => entry.expiresAt && now > new Date(entry.expiresAt).getTime(),
      ).length,
      active: db.keys.filter(
        (entry) =>
          !entry.banned && (!entry.expiresAt || now <= new Date(entry.expiresAt).getTime()),
      ).length,
    },
    files: db.files.length,
    defaultFile: db.settings.defaultFile,
    auditEntries: db.audit.length,
  };
}

module.exports = {
  DATA_DIR,
  PAYLOAD_DIR,
  audit,
  banKey,
  bindDevice,
  createKey,
  deleteFile,
  deleteKey,
  findKeyByHash,
  getDb,
  keyIsUsable,
  load,
  readFile,
  resetDevices,
  saveFile,
  sanitizeName,
  setDefaultFile,
  stats,
};
