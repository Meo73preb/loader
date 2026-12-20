"use strict";

const express = require("express");
const store = require("./store");
const { describeFilePlan } = require("./loader");
const {
  adminFromRequest,
  adminIpAllowed,
  randomKey,
  signAdminToken,
  verifyAdminKey,
} = require("./security");

const router = express.Router();

function adminOnly(req, res, next) {
  if (!adminIpAllowed(req)) {
    return res.status(403).json({ error: "IP này không nằm trong allowlist." });
  }
  if (!adminFromRequest(req)) {
    return res.status(401).json({ error: "Phiên admin không hợp lệ hoặc đã hết hạn." });
  }
  req.adminActor = "admin";
  return next();
}

function publicKey(record) {
  return {
    id: record.id,
    label: record.label,
    hint: record.hint,
    hash: record.hash,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    banned: record.banned,
    maxDevices: record.maxDevices,
    devices: record.devices.length,
    lastUsedAt: record.lastUsedAt,
    uses: record.uses || 0,
  };
}

router.post("/login", (req, res) => {
  if (!adminIpAllowed(req)) {
    return res.status(403).json({ error: "IP này không nằm trong allowlist." });
  }
  let ok = false;
  try {
    ok = verifyAdminKey(req.body?.adminKey);
  } catch (error) {
    console.error("[admin] verify error:", error.message);
    return res.status(500).json({ error: "Lỗi xác thực nội bộ." });
  }
  if (!ok) {
    store.audit("unknown", "admin.login.failed", req.ip || "");
    return res.status(401).json({ error: "Admin key không đúng." });
  }
  const token = signAdminToken();
  store.audit("admin", "admin.login.ok");
  return res.json({ token });
});

router.get("/session", adminOnly, (_req, res) => res.json({ ok: true }));

router.get("/stats", adminOnly, (_req, res) => {
  res.json({ stats: store.stats(), files: store.getDb().files });
});

router.get("/keys", adminOnly, (_req, res) => {
  res.json({ keys: store.getDb().keys.map(publicKey) });
});

router.post("/keys", adminOnly, (req, res) => {
  const { label, key, maxDevices, days } = req.body || {};
  let expiresAt = null;
  if (days !== undefined && days !== null && Number(days) > 0) {
    expiresAt = new Date(Date.now() + Number(days) * 86400000).toISOString();
  }
  try {
    const { record, plaintext } = store.createKey({
      label,
      key: typeof key === "string" && key.trim() ? key : randomKey(),
      maxDevices,
      expiresAt,
    });
    store.audit("admin", "key.create", `${record.id} ${record.label}`);
    return res.status(201).json({ key: publicKey(record), plaintext });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.patch("/keys/:id", adminOnly, (req, res) => {
  if (typeof req.body?.banned !== "boolean") {
    return res.status(400).json({ error: "Cần trường banned (boolean)." });
  }
  const record = store.banKey(req.params.id, req.body.banned);
  if (!record) return res.status(404).json({ error: "Không tìm thấy key." });
  store.audit("admin", record.banned ? "key.ban" : "key.unban", record.id);
  return res.json({ key: publicKey(record) });
});

router.post("/keys/:id/reset-devices", adminOnly, (req, res) => {
  const record = store.resetDevices(req.params.id);
  if (!record) return res.status(404).json({ error: "Không tìm thấy key." });
  store.audit("admin", "key.reset-devices", record.id);
  res.json({ key: publicKey(record) });
});

router.delete("/keys/:id", adminOnly, (req, res) => {
  const deleted = store.deleteKey(req.params.id);
  if (!deleted) return res.status(404).json({ error: "Không tìm thấy key." });
  store.audit("admin", "key.delete", req.params.id);
  return res.json({ ok: true });
});

router.get("/files", adminOnly, (_req, res) => {
  const db = store.getDb();
  res.json({
    files: db.files.map((file) => {
      let plan = null;
      try {
        const content = store.readFile(file.name);
        if (content !== null) plan = describeFilePlan(file.name, content);
      } catch {
        plan = null;
      }
      return {
        ...file,
        isDefault: file.name === db.settings.defaultFile,
        chunkCount: plan ? plan.chunkCount : 0,
        chunkMode: plan ? plan.mode : "—",
        balanced: plan ? plan.balanced : false,
        planWarnings: plan ? plan.warnings.length : 0,
      };
    }),
    defaultFile: db.settings.defaultFile,
  });
});

// Phân tích cách chia chunk cho nội dung đang soạn (chưa lưu file).
router.post("/files/analyze", adminOnly, (req, res) => {
  const { name, content } = req.body || {};
  let source = typeof content === "string" ? content : null;
  if (source === null && typeof name === "string" && name.trim()) {
    try {
      source = store.readFile(name);
    } catch {
      source = null;
    }
  }
  if (typeof source !== "string" || !source.trim()) {
    return res.status(400).json({ error: "Chưa có nội dung Lua để phân tích." });
  }
  return res.json({
    name: name || "(chưa đặt tên)",
    plan: describeFilePlan(name || "payload", source),
  });
});

router.get("/files/:name", adminOnly, (req, res) => {
  try {
    const content = store.readFile(req.params.name);
    if (content === null) return res.status(404).json({ error: "Không tìm thấy file." });
    return res.json({ name: req.params.name, content });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.post("/files", adminOnly, (req, res) => {
  const { name, content } = req.body || {};
  if (typeof content !== "string" || !content.trim()) {
    return res.status(400).json({ error: "Nội dung Lua không được rỗng." });
  }
  const bytes = Buffer.byteLength(content, "utf8");
  if (bytes > Number(process.env.MAX_FILE_BYTES || 524288)) {
    return res.status(413).json({ error: "File vượt quá giới hạn 512 KB." });
  }
  try {
    const meta = store.saveFile(name, content);
    const plan = describeFilePlan(meta.name, content);
    store.audit(
      "admin",
      "file.upload",
      `${meta.name} ${meta.size}B chunks=${plan.chunkCount} mode=${plan.mode} balanced=${plan.balanced}`,
    );
    return res.status(201).json({ file: meta, plan });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.delete("/files/:name", adminOnly, (req, res) => {
  try {
    const deleted = store.deleteFile(req.params.name);
    if (!deleted) return res.status(404).json({ error: "Không tìm thấy file." });
    store.audit("admin", "file.delete", req.params.name);
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.post("/files/:name/default", adminOnly, (req, res) => {
  try {
    const name = store.setDefaultFile(req.params.name);
    store.audit("admin", "file.default", name);
    return res.json({ defaultFile: name });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.get("/audit", adminOnly, (_req, res) => {
  res.json({ audit: store.getDb().audit.slice(0, 100) });
});

module.exports = { router, adminOnly };
