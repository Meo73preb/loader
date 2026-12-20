#!/usr/bin/env node
"use strict";

/**
 * Sinh admin key mạnh + SHA-256 tương ứng.
 *
 *   node tools/new-admin.js
 *
 * - Lưu key thô trong password manager.
 * - Chỉ đặt SHA-256 vào ADMIN_KEY_SHA256 trên Vercel.
 * - Không commit key hoặc file .env.
 */

const crypto = require("crypto");

const adminKey = `ADM-${crypto.randomBytes(24).toString("base64url")}`;
const hash = crypto.createHash("sha256").update(adminKey, "utf8").digest("hex");

console.log("=".repeat(68));
console.log("  ADMIN KEY — chỉ hiển thị một lần, hãy lưu ngay");
console.log("=".repeat(68));
console.log(`\nAdmin key thô : ${adminKey}\n`);
console.log("Đặt trong Vercel → Project Settings → Environment Variables:");
console.log(`ADMIN_KEY_SHA256 = ${hash}\n`);
console.log("Kiểm tra lại local:");
console.log(`node tools/hash-key.js "${adminKey}"`);
console.log("=".repeat(68));
