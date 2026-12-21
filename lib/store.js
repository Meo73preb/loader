"use strict";
/**
 * Store v1.5 — cảnh báo Render Free ephemeral
 * - db.json lưu keys/files/audit + revokedLicenses
 * - Render Free: filesystem local mất khi redeploy/restart/spin down, không có disk [render.com/docs/free]
 *   → session/nonce/revoke duy nhất ở đây sẽ mất → phải dùng DB ngoài (DATABASE_URL) cho production
 *   File này giữ API tương thích nhưng log cảnh báo rõ.
 */
const fs = require("fs");
const path = require("path");
let securityRequire;
function getSecurity() {
  if (!securityRequire) securityRequire = require("./security");
  return securityRequire;
}

const ROOT = path.join(__dirname, "..");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, "data"));
const PAYLOAD_DIR = path.resolve(process.env.PAYLOAD_DIR || path.join(ROOT, "payloads"));
const DB_FILE = path.join(DATA_DIR, "db.json");
const AUDIT_LIMIT = 500;

const emptyDb = () => ({
  schema: 2,
  createdAt: new Date().toISOString(),
  settings: { defaultFile: process.env.DEFAULT_FILE || "example" },
  keys: [],
  files: [],
  audit: [],
  revokedLicenses: [], // {licenseId, reason, at}
  // external Postgres sẽ thay thế khi có DATABASE_URL
});

let db = emptyDb();

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PAYLOAD_DIR, { recursive: true });
}

function persist() {
  ensureDirs();
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, DB_FILE);
}

function load() {
  ensureDirs();
  if (process.env.DATABASE_URL) {
    console.log("[store] DATABASE_URL đã cấu hình — khuyên dùng Postgres ngoài cho session/revoke bền; db.json chỉ là cache");
  } else {
    console.warn("[store][Render Free] Lưu ý: db.json trên filesystem ephemeral sẽ mất khi redeploy/restart/spin down. Không dùng cho production. Xem docs/PLAN-UPGRADE §5");
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
      db = { ...emptyDb(), ...parsed };
      db.settings = { ...emptyDb().settings, ...(parsed.settings || {}) };
      if (!Array.isArray(db.keys)) db.keys = [];
      if (!Array.isArray(db.files)) db.files = [];
      if (!Array.isArray(db.audit)) db.audit = [];
      if (!Array.isArray(db.revokedLicenses)) db.revokedLicenses = [];
    } catch (e) {
      const backup = `${DB_FILE}.corrupt-${Date.now()}`;
      fs.copyFileSync(DB_FILE, backup);
      console.error(`[store] db.json lỗi, sao lưu ${backup}`);
      db = emptyDb();
      persist();
    }
  } else {
    persist();
  }
  // đồng bộ file payload
  const names = fs.readdirSync(PAYLOAD_DIR).filter(n => n.endsWith(".lua") && !n.startsWith("."));
  for (const fn of names) {
    const name = fn.replace(/\.lua$/, "");
    if (db.files.some(e => e.name === name)) continue;
    const buf = fs.readFileSync(path.join(PAYLOAD_DIR, fn));
    db.files.push({ name, size: buf.length, sha256: require("./security").sha256OfBuffer(buf), updatedAt: new Date().toISOString(), createdAt: new Date().toISOString() });
  }
  if (!db.files.find(e => e.name === db.settings.defaultFile)) {
    db.settings.defaultFile = db.files[0]?.name || "example";
  }
  persist();
  return db;
}

function getDb() { return db; }

function audit(actor, action, detail = "") {
  const { randomToken } = getSecurity();
  db.audit.unshift({ at: new Date().toISOString(), actor: String(actor||"system").slice(0,60), action: String(action).slice(0,60), detail: String(detail).slice(0,240), id: randomToken(4) });
  if (db.audit.length > AUDIT_LIMIT) db.audit.length = AUDIT_LIMIT;
  persist();
}

function createKey({ label, key, maxDevices=1, expiresAt=null, prefix="HL" }) {
  const { randomKey, hashUserKey } = getSecurity();
  const plaintext = ((key && String(key).trim()) || randomKey(prefix)).replace(/\s+/g,"");
  if (plaintext.length < 6) throw new Error("Key phải có ít nhất 6 ký tự.");
  if (plaintext.length > 128) throw new Error("Key quá dài.");
  const hash = hashUserKey(plaintext);
  if (db.keys.some(e => e.hash === hash)) throw new Error("Key này đã tồn tại.");
  const rec = { id: require("./security").randomToken(6), label: String(label||"Chưa đặt tên").slice(0,80), hash, hint: `${plaintext.slice(0,5)}…${plaintext.slice(-3)}`, createdAt: new Date().toISOString(), expiresAt: expiresAt||null, banned:false, revoked:false, maxDevices: Math.max(1, Math.min(20, Number(maxDevices)||1)), devices:[], lastUsedAt:null, uses:0 };
  db.keys.push(rec); persist(); return { record: rec, plaintext };
}
function findKeyByHash(hash){ return db.keys.find(e=>e.hash===hash)||null; }
function findKeyById(id){ return db.keys.find(e=>e.id===id)||null; }
function isRevoked(licenseId){
  if (!licenseId) return false;
  if (db.revokedLicenses.some(r=>r.licenseId===licenseId)) return true;
  const rec = db.keys.find(k=>k.id===licenseId);
  return !!(rec && rec.revoked);
}
function revokeLicense(licenseId, reason="manual"){
  const rec = findKeyById(licenseId);
  if (!rec) return null;
  rec.revoked = true; rec.revokedAt = new Date().toISOString(); rec.revokeReason = String(reason).slice(0,120);
  if (!db.revokedLicenses.some(r=>r.licenseId===licenseId)) db.revokedLicenses.push({ licenseId, reason, at: new Date().toISOString() });
  persist();
  audit("admin", "license.revoke", `${licenseId} reason=${reason}`);
  // revoke session trong session-manager
  try { require("./session-manager").revokeSessionsByLicense(licenseId); } catch {}
  return rec;
}
function unrevokeLicense(licenseId){
  const rec = findKeyById(licenseId);
  if (!rec) return null;
  rec.revoked = false; delete rec.revokedAt;
  db.revokedLicenses = db.revokedLicenses.filter(r=>r.licenseId!==licenseId);
  persist(); return rec;
}
function banKey(id,banned){ const r=findKeyById(id); if(!r) return null; r.banned=Boolean(banned); r.updatedAt=new Date().toISOString(); persist(); return r; }
function deleteKey(id){ const b=db.keys.length; db.keys=db.keys.filter(e=>e.id!==id); if(db.keys.length===b) return false; db.revokedLicenses=db.revokedLicenses.filter(r=>r.licenseId!==id); persist(); return true; }
function resetDevices(id){ const r=findKeyById(id); if(!r) return null; r.devices=[]; persist(); return r; }
function keyIsUsable(rec){
  if (!rec) return "Key không tồn tại.";
  if (rec.revoked) return "Key đã bị thu hồi (revoked).";
  if (rec.banned) return "Key đã bị khoá (ban).";
  if (rec.expiresAt && Date.now()>new Date(rec.expiresAt).getTime()) return "Key đã hết hạn.";
  return null;
}
function bindDevice(rec,hwidHash){ if(!rec.devices.includes(hwidHash)){ if(rec.devices.length>=rec.maxDevices) return "Key đã đạt giới hạn số thiết bị."; rec.devices.push(hwidHash); } rec.lastUsedAt=new Date().toISOString(); rec.uses=Number(rec.uses||0)+1; persist(); return null; }
function sanitizeName(v){ const n=String(v||"").trim().toLowerCase().replace(/\.lua$/,"").replace(/[^a-z0-9_-]/g,"-").replace(/-{2,}/g,"-").replace(/^[-_]+|[-_]+$/g,"").slice(0,48); return n||null; }
function payloadPath(name){ const s=sanitizeName(name); if(!s) throw new Error("Tên file không hợp lệ."); const resolved=path.resolve(PAYLOAD_DIR, `${s}.lua`); if(!resolved.startsWith(path.resolve(PAYLOAD_DIR)+path.sep)) throw new Error("Đường dẫn file không hợp lệ."); return {name:s, path:resolved}; }
function saveFile(name,content){ const t=payloadPath(name); const buf=Buffer.from(content,"utf8"); if(buf.length>524288) throw new Error("File vượt 512KB"); fs.writeFileSync(t.path, buf, {mode:0o600}); const ex=db.files.find(e=>e.name===t.name); const meta={name:t.name, size:buf.length, sha256: getSecurity().sha256OfBuffer(buf), updatedAt:new Date().toISOString(), createdAt: ex?.createdAt||new Date().toISOString()}; if(ex) Object.assign(ex,meta); else db.files.push(meta); persist(); return meta; }
function readFile(name){ const t=payloadPath(name); if(!fs.existsSync(t.path)) return null; return fs.readFileSync(t.path,"utf8"); }
function deleteFile(name){ const t=payloadPath(name); if(name==="example") throw new Error("Không thể xoá payload mẫu."); if(fs.existsSync(t.path)) fs.unlinkSync(t.path); const b=db.files.length; db.files=db.files.filter(e=>e.name!==t.name); if(b===db.files.length) return false; if(db.settings.defaultFile===t.name) db.settings.defaultFile=db.files[0]?.name||"example"; persist(); return true; }
function setDefaultFile(name){ const s=sanitizeName(name); if(!db.files.some(e=>e.name===s)) throw new Error("File không tồn tại."); db.settings.defaultFile=s; persist(); return s; }
function stats(){ const now=Date.now(); return { keys:{total:db.keys.length, banned:db.keys.filter(e=>e.banned).length, revoked:db.keys.filter(e=>e.revoked).length, expired:db.keys.filter(e=>e.expiresAt&&now>new Date(e.expiresAt).getTime()).length, active:db.keys.filter(e=>!e.banned&&!e.revoked&&(!e.expiresAt||now<=new Date(e.expiresAt).getTime())).length}, files:db.files.length, defaultFile:db.settings.defaultFile, auditEntries:db.audit.length, revokedLicenses:db.revokedLicenses.length }; }

module.exports = { DATA_DIR, PAYLOAD_DIR, audit, banKey, bindDevice, createKey, deleteFile, deleteKey, findKeyByHash, findKeyById, getDb, isRevoked, keyIsUsable, load, readFile, revokeLicense, unrevokeLicense, resetDevices, saveFile, sanitizeName, setDefaultFile, stats };
