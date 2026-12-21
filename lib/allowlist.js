"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ALLOWLIST_PATH = path.join(__dirname, "..", "config", "allowlist.json");
let allowlist = { files: {}, defaultFile: "example", enforceVersionPin: true, allowUnknownFile: false };

try {
  if (fs.existsSync(ALLOWLIST_PATH)) {
    const raw = JSON.parse(fs.readFileSync(ALLOWLIST_PATH, "utf8"));
    allowlist = { ...allowlist, ...raw };
  }
} catch (e) {
  console.error("[allowlist] không đọc được config, dùng mặc định:", e.message);
}

function isFileAllowed(file, version) {
  if (!file || typeof file !== "string") return { ok: false, reason: "Thiếu file" };
  const f = allowlist.files[file];
  if (!f) {
    if (allowlist.allowUnknownFile) return { ok: true, note: "allowUnknownFile" };
    return { ok: false, reason: `File '${file}' không nằm trong allowlist` };
  }
  if (allowlist.enforceVersionPin) {
    if (!version || typeof version !== "string") return { ok: false, reason: "Thiếu version (phải pin commit SHA/version)" };
    if (!f.versions.includes(version)) return { ok: false, reason: `Version '${version}' không được phép cho file '${file}' (allow: ${f.versions.join(", ")})` };
  }
  return { ok: true, meta: f };
}

function validateAndVerifyContent(file, version, content) {
  const check = isFileAllowed(file, version);
  if (!check.ok) return check;
  const meta = check.meta;
  if (meta && meta.sha256 && content) {
    const hash = crypto.createHash("sha256").update(content, "utf8").digest("hex");
    if (hash !== meta.sha256.toLowerCase()) {
      return { ok: false, reason: "payload hash sai — upstream integrity failed (ghép sai commit hoặc file bị sửa)" };
    }
  }
  // check size
  if (content && meta.maxBytes && Buffer.byteLength(content, "utf8") > meta.maxBytes) {
    return { ok: false, reason: `payload vượt maxBytes ${meta.maxBytes}` };
  }
  return { ok: true, meta };
}

function listAllowedFiles() {
  return Object.keys(allowlist.files);
}

module.exports = { isFileAllowed, validateAndVerifyContent, listAllowedFiles, getAllowlist: () => allowlist };
