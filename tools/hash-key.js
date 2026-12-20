#!/usr/bin/env node
"use strict";

/**
 * Tính SHA-256 của một key.
 * Dùng cho ADMIN_KEY_SHA256 (.env / Vercel Environment Variables).
 *
 *   node tools/hash-key.js "mat-khau-admin-rat-manh"
 *   node tools/hash-key.js            -> đọc key từ stdin (không lưu shell history)
 */

const crypto = require("crypto");
const readline = require("readline");

function sha256(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

async function main() {
  const argument = process.argv.slice(2).join(" ").trim();
  if (argument) {
    console.log(sha256(argument));
    return;
  }

  if (!process.stdin.isTTY) {
    let input = "";
    for await (const chunk of process.stdin) input += chunk;
    const key = input.replace(/\r?\n$/, "");
    if (!key) {
      console.error("Không nhận được key từ stdin.");
      process.exit(1);
    }
    console.log(sha256(key));
    return;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl.question("Nhập key (sẽ hiện trên màn hình): ", (key) => {
    rl.close();
    if (!key.trim()) {
      console.error("Key rỗng.");
      process.exit(1);
    }
    console.log("\nSHA-256:", sha256(key.trim()));
    console.log("Dán giá trị này vào ADMIN_KEY_SHA256 (hoặc KEY tương ứng).");
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
