"use strict";

/**
 * Bộ làm rối Lua cơ bản, tự viết, không phụ thuộc dịch vụ ngoài.
 *
 * Các bước:
 *   1. Tokenize Lua/Luau và XOÁ TOÀN BỘ comment (-- và --[[ ]]).
 *   2. Nén toàn bộ source thành một chuỗi byte đã dịch (cộng modulo 256).
 *   3. Mã hoá hex, cắt thành nhiều mảnh, xáo thứ tự, giấu trong bảng Lua.
 *   4. Chèn một wrapper nhỏ giải mã rồi `loadstring/load` để chạy.
 *   5. Chỉ giữ DUY NHẤT một comment --[[ ]] ở đầu để nhận diện file.
 *
 * Đây là obfuscation, KHÔNG phải mã hoá. Người kiểm soát client vẫn có thể
 * hook loadstring hoặc dump bộ nhớ để lấy source. Không đặt secret vĩnh viễn
 * trong bootstrap.
 */

const crypto = require("crypto");
const { stripComments } = require("./lua-tools");

function randomInt(min, max) {
  return crypto.randomInt(min, max + 1);
}

function shuffle(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapWith = crypto.randomInt(0, index + 1);
    [result[index], result[swapWith]] = [result[swapWith], result[index]];
  }
  return result;
}

function luaQuote(text) {
  return `"${String(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, " ")}"`;
}

function obfuscate(source, options = {}) {
  const clean = stripComments(String(source ?? ""));
  if (!clean.trim()) {
    throw new Error("Không có nội dung để làm rối.");
  }

  const header =
    options.header ||
    `HashLab secure loader · mã nguồn đã được làm rối · không chứa admin key`;

  const bytes = Buffer.from(clean, "utf8");
  const shift = randomInt(1, 250);
  const encoded = Buffer.alloc(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) {
    encoded[index] = (bytes[index] + shift) & 255;
  }
  const hex = encoded.toString("hex");

  // Cắt hex thành 3–5 mảnh với độ dài ngẫu nhiên, rồi xáo thứ tự lưu.
  const pieceCount = randomInt(3, 5);
  const cuts = new Set();
  while (cuts.size < pieceCount - 1 && hex.length > pieceCount * 8) {
    cuts.add(randomInt(1, hex.length - 1));
  }
  const orderedCuts = [0, ...[...cuts].sort((a, b) => a - b), hex.length];
  const pieces = [];
  for (let index = 0; index < orderedCuts.length - 1; index += 1) {
    pieces.push(hex.slice(orderedCuts[index], orderedCuts[index + 1]));
  }

  const order = shuffle(pieces.map((_, index) => index));
  const stored = order.map((originalIndex) => pieces[originalIndex]);
  // `a` chứa các mảnh theo thứ tự đã xáo; `o` phải là hoán vị NGHỊCH ĐẢO để
  // ghép lại đúng thứ tự gốc: pieces[0] + pieces[1] + ... + pieces[n-1].
  const decodeOrder = pieces.map((_, originalIndex) => order.indexOf(originalIndex) + 1);

  const wrapper = [
    `--[[ ${header.replace(/\]\]/g, "")} ]]`,
    `local a={${stored.map(luaQuote).join(",")}}`,
    `local o={${decodeOrder.join(",")}}`,
    `local h=""`,
    `for i=1,#o do h=h..a[o[i]] end`,
    `local b={}`,
    `for c in h:gmatch("%x%x") do b[#b+1]=string.char((tonumber(c,16)-${shift})%256) end`,
    `local f,e=(loadstring or load)(table.concat(b),"@hashlab/secure")`,
    `if not f then error("[HashLab] Loader không hợp lệ: "..tostring(e),0) end`,
    `return f()`,
    "",
  ].join("\n");

  return wrapper;
}

module.exports = { obfuscate };
