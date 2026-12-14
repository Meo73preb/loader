#!/usr/bin/env node
"use strict";

/**
 * Làm rối một file Lua/Luau bằng bộ obfuscator nội bộ.
 *
 *   node tools/obfuscate.js client/loader.lua -o loader.obf.lua
 *   node tools/obfuscate.js payload.lua > payload.obf.lua
 *
 * - Xoá toàn bộ comment, chỉ giữ một header --[[ ... ]] ở đầu.
 * - KHÔNG dùng cho payload còn marker --@@CHUNK nếu bạn muốn server chia
 *   theo marker (comment sẽ bị xoá). Hãy làm rối loader/client thay vì payload.
 *
 * Obfuscation không phải mã hoá: người chạy được code vẫn có thể lấy lại source.
 */

const fs = require("fs");
const path = require("path");
const { obfuscate } = require("../lib/lua-obfuscator");

function usage() {
  console.log("Dùng: node tools/obfuscate.js <input.lua> [-o output.lua] [--header \"...\"]");
}

const args = process.argv.slice(2);
if (!args.length || args.includes("-h") || args.includes("--help")) {
  usage();
  process.exit(args.length ? 0 : 1);
}

let input = null;
let output = null;
let header = null;

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "-o" || arg === "--output") {
    output = args[index + 1] || null;
    index += 1;
  } else if (arg === "--header") {
    header = args[index + 1] || null;
    index += 1;
  } else if (!arg.startsWith("-") && !input) {
    input = arg;
  } else {
    console.error(`Tham số không hợp lệ: ${arg}`);
    usage();
    process.exit(1);
  }
}

if (!input) {
  usage();
  process.exit(1);
}

try {
  const source = fs.readFileSync(input, "utf8");
  if (/^--@@CHUNK\s+\d+\s*$/m.test(source)) {
    console.warn("[obfuscate] Cảnh báo: file có marker --@@CHUNK; comment marker sẽ bị xoá.");
  }
  const packed = obfuscate(source, {
    header: header || `HashLab · ${path.basename(input)} · mã nguồn đã được làm rối`,
  });
  if (output) {
    fs.writeFileSync(output, packed, "utf8");
    console.error(`[obfuscate] Đã ghi ${output} (${Buffer.byteLength(packed, "utf8")} byte).`);
  } else {
    process.stdout.write(packed);
  }
} catch (error) {
  console.error(`[obfuscate] Lỗi: ${error.message}`);
  process.exit(1);
}
