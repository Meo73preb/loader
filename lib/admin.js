"use strict";

const express = require("express");
const store = require("./store");
const { describeFilePlan } = require("./loader");
const { adminFromRequest, adminIpAllowed, randomKey, signAdminToken, verifyAdminKey } = require("./security");
const router = express.Router();

function adminOnly(req, res, next) {
  if (!adminIpAllowed(req)) return res.status(403).json({ error: "IP này không nằm trong allowlist." });
  if (!adminFromRequest(req)) return res.status(401).json({ error: "Phiên admin không hợp lệ hoặc đã hết hạn." });
  req.adminActor = "admin";
  return next();
}
function publicKey(record) {
  const suffix = String(record.hint || "").split("…").pop().slice(-3);
  return { id: record.id, label: record.label, hint: `••••…${suffix}`, createdAt: record.createdAt, expiresAt: record.expiresAt, banned: record.banned, maxDevices: record.maxDevices, devices: record.devices.length, lastUsedAt: record.lastUsedAt, uses: record.uses || 0 };
}

router.post("/login", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!adminIpAllowed(req)) return res.status(403).json({ error: "IP này không nằm trong allowlist." });
  let ok = false;
  try { ok = verifyAdminKey(req.body?.adminKey); }
  catch { return res.status(503).json({ error: "Admin authentication is not configured." }); }
  if (!ok) {
    await store.audit("unknown", "admin.login.failed", req.ip || "");
    return res.status(401).json({ error: "Admin key không đúng." });
  }
  const token = signAdminToken();
  await store.audit("admin", "admin.login.ok");
  return res.json({ token });
});
router.get("/session", adminOnly, (_req, res) => res.json({ ok: true }));
router.get("/stats", adminOnly, async (_req, res) => {
  const db = await store.getDb();
  res.json({ stats: await store.stats(), files: db.files });
});
router.get("/keys", adminOnly, async (_req, res) => {
  const db = await store.getDb();
  res.json({ keys: db.keys.map(publicKey) });
});
router.post("/keys", adminOnly, async (req, res) => {
  const { label, key, maxDevices, days } = req.body || {};
  const dayCount = days == null || days === "" ? 0 : Number(days);
  if (!Number.isFinite(dayCount) || dayCount < 0 || dayCount > 36500) return res.status(400).json({ error: "days phải nằm trong khoảng 0–36500." });
  const expiresAt = dayCount > 0 ? new Date(Date.now() + dayCount * 86400000).toISOString() : null;
  try {
    const { record, plaintext } = await store.createKey({ label, key: typeof key === "string" && key.trim() ? key : randomKey(), maxDevices, expiresAt });
    await store.audit("admin", "key.create", `${record.id} ${record.label}`);
    return res.status(201).json({ key: publicKey(record), plaintext });
  } catch (error) { return res.status(400).json({ error: error.message }); }
});
router.patch("/keys/:id", adminOnly, async (req, res) => {
  if (typeof req.body?.banned !== "boolean") return res.status(400).json({ error: "Cần trường banned (boolean)." });
  const record = await store.banKey(req.params.id, req.body.banned);
  if (!record) return res.status(404).json({ error: "Không tìm thấy key." });
  await store.audit("admin", record.banned ? "key.ban" : "key.unban", record.id);
  return res.json({ key: publicKey(record) });
});
router.post("/keys/:id/reset-devices", adminOnly, async (req, res) => {
  const record = await store.resetDevices(req.params.id);
  if (!record) return res.status(404).json({ error: "Không tìm thấy key." });
  await store.audit("admin", "key.reset-devices", record.id);
  return res.json({ key: publicKey(record) });
});
router.delete("/keys/:id", adminOnly, async (req, res) => {
  if (!await store.deleteKey(req.params.id)) return res.status(404).json({ error: "Không tìm thấy key." });
  await store.audit("admin", "key.delete", req.params.id);
  return res.json({ ok: true });
});
router.get("/files", adminOnly, async (_req, res) => {
  const db = await store.getDb();
  const files = await Promise.all(db.files.map(async (file) => {
    let plan = null;
    try { const content = await store.readFile(file.name); if (content !== null) plan = describeFilePlan(file.name, content); }
    catch { plan = null; }
    return { ...file, isDefault: file.name === db.settings.defaultFile, chunkCount: plan ? plan.chunkCount : 0, chunkMode: plan ? plan.mode : "—", balanced: plan ? plan.balanced : false, planWarnings: plan ? plan.warnings.length : 0 };
  }));
  res.json({ files, defaultFile: db.settings.defaultFile });
});
router.post("/files/analyze", adminOnly, async (req, res) => {
  const { name, content } = req.body || {};
  let source = typeof content === "string" ? content : null;
  if (source === null && typeof name === "string" && name.trim()) {
    try { source = await store.readFile(name); } catch { source = null; }
  }
  if (typeof source !== "string" || !source.trim()) return res.status(400).json({ error: "Chưa có nội dung Lua để phân tích." });
  return res.json({ name: name || "(chưa đặt tên)", plan: describeFilePlan(name || "payload", source) });
});
router.get("/files/:name", adminOnly, async (req, res) => {
  try {
    const content = await store.readFile(req.params.name);
    if (content === null) return res.status(404).json({ error: "Không tìm thấy file." });
    return res.json({ name: req.params.name, content });
  } catch (error) { return res.status(400).json({ error: error.message }); }
});
router.post("/files", adminOnly, async (req, res) => {
  const { name, content } = req.body || {};
  if (typeof content !== "string" || !content.trim()) return res.status(400).json({ error: "Nội dung Lua không được rỗng." });
  if (Buffer.byteLength(content, "utf8") > Number(process.env.MAX_FILE_BYTES || 524288)) return res.status(413).json({ error: "File vượt quá giới hạn 512 KB." });
  try {
    const meta = await store.saveFile(name, content);
    const plan = describeFilePlan(meta.name, content);
    await store.audit("admin", "file.upload", `${meta.name} ${meta.size}B chunks=${plan.chunkCount} mode=${plan.mode} balanced=${plan.balanced}`);
    return res.status(201).json({ file: meta, plan });
  } catch (error) { return res.status(400).json({ error: error.message }); }
});
router.delete("/files/:name", adminOnly, async (req, res) => {
  try {
    if (!await store.deleteFile(req.params.name)) return res.status(404).json({ error: "Không tìm thấy file." });
    await store.audit("admin", "file.delete", req.params.name);
    return res.json({ ok: true });
  } catch (error) { return res.status(400).json({ error: error.message }); }
});
router.post("/files/:name/default", adminOnly, async (req, res) => {
  try {
    const name = await store.setDefaultFile(req.params.name);
    await store.audit("admin", "file.default", name);
    return res.json({ defaultFile: name });
  } catch (error) { return res.status(400).json({ error: error.message }); }
});
router.get("/audit", adminOnly, async (_req, res) => {
  const db = await store.getDb();
  res.json({ audit: db.audit.slice(0, 100) });
});
module.exports = { router, adminOnly };
