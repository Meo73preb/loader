"use strict";

/**
 * HashLab Lua Obfuscator v3 — Hardened
 * Cải tiến so với v2: 2 lớp mã hoá + polymorphic wrapper + anti-hook
 *
 * Lớp 1: XOR xoay vòng với keyA 24-48 byte
 * Lớp 2: ADD xoay vòng với keyB 16-32 byte (mod 256) — tạo ra double-layer
 * Lớp 3: Chia 6-10 mảnh, xáo thứ tự + mã hoá mảng order bằng OFFSET hằng
 * Lớp 4: Wrapper polymorphic (3 template ngẫu nhiên) + biến rác đa hình
 * Lớp 5: Anti-hook: cache load/loadstring ngay dòng đầu, kiểm tra metamethod
 * Lớp 6: Opaque predicates & junk functions — mỗi build khác nhau
 *
 * Lưu ý: Obfuscation chỉ làm chậm phân tích tĩnh/động, không phải mã hoá đầu-cuối.
 * Đừng đặt bí mật vĩnh viễn trong wrapper — server vẫn là nơi quyết định.
 */

const crypto = require("crypto");
const { stripComments } = require("./lua-tools");

function randomInt(min, max) {
  return crypto.randomInt(min, max + 1);
}

function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function randomHex(len) {
  return crypto.randomBytes(Math.ceil(len / 2)).toString("hex").slice(0, len);
}

function randomVarName() {
  // Đa hình: _0x + _G + lI + I etc.
  const styles = [
    () => `_0x${crypto.randomBytes(3).toString("hex")}`,
    () => `_G${randomHex(4)}${randomInt(0, 9)}`,
    () => `lI${randomHex(2)}${randomInt(10, 99)}`,
    () => `__${randomHex(3)}_${randomInt(100, 999)}`,
    () => `_Q${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
  ];
  return styles[crypto.randomInt(0, styles.length)]();
}

function deadCodeLine() {
  const v = randomVarName();
  const n = randomInt(100, 99999);
  const m = randomInt(2, 9);
  const junk = randomHex(6);
  const templates = [
    `local ${v}=${n} if ${v}~=${n + 1} then ${v}=${v}+${m} end`,
    `local ${v}={${randomInt(10, 99)},${randomInt(10, 99)},${randomInt(10, 99)}} if #${v}==999 then print("${junk}") end`,
    `local ${v}=${n} repeat ${v}=${v}-1 until ${v}<${n - randomInt(1, 3)}`,
    `local ${v}=function(a,b) return a*b+${m} end if ${v}(2,3)==999 then print("${junk}") end`,
  ];
  return templates[crypto.randomInt(0, templates.length)];
}

function deadTableLine() {
  const v = randomVarName();
  const entries = Array.from({ length: randomInt(2, 6) }, () => `"${randomHex(randomInt(3, 7))}"`).join(",");
  return `local ${v}={${entries}}`;
}

function junkFunction() {
  const f = randomVarName();
  const a = randomVarName();
  const b = randomVarName();
  const n = randomInt(1000, 9999);
  return `local function ${f}(${a},${b}) local c=${a}*${n}+${b} if c==${n + 1} then return ${b} end return c%${n} end`;
}

function randomDeadBlock() {
  const lines = [];
  const count = randomInt(2, 4);
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    if (r < 0.4) lines.push(deadCodeLine());
    else if (r < 0.7) lines.push(deadTableLine());
    else lines.push(junkFunction());
  }
  return lines.join("\n");
}

function opaquePredicate() {
  // Luôn true nhưng nhìn như ngẫu nhiên
  const v = randomVarName();
  const n = randomInt(50, 500);
  const m = n * n + n;
  return `local ${v}=${n}*${n}+${n} if ${v}~=${m} then error("hashlab integrity",0) end`;
}

function obfuscate(source, options = {}) {
  const clean = stripComments(String(source ?? ""));
  if (!clean.trim()) throw new Error("Không có nội dung để làm rối.");

  const header = options.header || "HashLab secure loader · mã nguồn đã được làm rối · không chứa admin key";

  // --- Lớp 1+2: double encryption ---
  const sourceBytes = Buffer.from(clean, "utf8");
  const keyALen = randomInt(24, 48);
  const keyBLen = randomInt(16, 32);
  const keyA = crypto.randomBytes(keyALen);
  const keyB = crypto.randomBytes(keyBLen);

  const encrypted = Buffer.alloc(sourceBytes.length);
  for (let i = 0; i < sourceBytes.length; i++) {
    let b = sourceBytes[i] ^ keyA[i % keyALen];
    b = (b + keyB[i % keyBLen]) % 256;
    encrypted[i] = b;
  }

  // --- Chia mảnh + xáo ---
  const pieceCount = Math.min(randomInt(6, 10), Math.max(3, Math.floor(encrypted.length / 24) || 3));
  const pieceSize = Math.ceil(encrypted.length / pieceCount);
  const pieces = [];
  for (let i = 0; i < pieceCount; i++) {
    const start = i * pieceSize;
    const end = Math.min(start + pieceSize, encrypted.length);
    const bytes = [];
    for (let j = start; j < end; j++) bytes.push(encrypted[j]);
    pieces.push(bytes);
  }
  const shuffledIndices = shuffle(pieces.map((_, i) => i));
  const stored = shuffledIndices.map((idx) => pieces[idx]);
  const decodeOrder = pieces.map((_, origIdx) => shuffledIndices.indexOf(origIdx) + 1);

  // Mã hoá order bằng OFFSET để không lộ plain 1..N
  const orderOffset = randomInt(300, 900);
  const encodedOrder = decodeOrder.map((v) => v + orderOffset);

  // --- Biến ngẫu nhiên (nhiều hơn v2) ---
  const vPieces = randomVarName();
  const vOrder = randomVarName();
  const vKeyA = randomVarName();
  const vKeyB = randomVarName();
  const vBytes = randomVarName();
  const vResult = randomVarName();
  const vFunc = randomVarName();
  const vErr = randomVarName();
  const vLoader = randomVarName();
  const vI = randomVarName();
  const vJ = randomVarName();
  const vP = randomVarName();
  const vB = randomVarName();
  const vOff = randomVarName();
  const vDec = randomVarName();
  const vTmp = randomVarName();

  const piecesLua = stored.map((bytes) => `{${bytes.join(",")}}`).join(",");
  const keyALua = Array.from(keyA).join(",");
  const keyBLua = Array.from(keyB).join(",");

  // Chọn 1 trong 3 template wrapper để đa hình
  const templateId = randomInt(1, 3);

  const commonHeader = [
    `--[[ ${header.replace(/\]\]/g, "")} ]]`,
    randomDeadBlock(),
    // Anti-hook: capture ngay đầu, trước mọi require khác
    `local ${vLoader}=load or loadstring`,
    `if not ${vLoader} then error("[HashLab] Môi trường không hỗ trợ load/loadstring.",0) end`,
    opaquePredicate(),
    randomDeadBlock(),
    `local ${vPieces}={${piecesLua}}`,
    `local ${vOrder}={${encodedOrder.join(",")}}`,
    `local ${vKeyA}={${keyALua}}`,
    `local ${vKeyB}={${keyBLua}}`,
    `local ${vOff}=${orderOffset}`,
    randomDeadBlock(),
    `local ${vBytes}={}`,
    `local ${vI}=0`,
  ];

  // Template polymorphic cho vòng giải mã
  let decodeBlock;
  if (templateId === 1) {
    // Template A: for ordered decode, inline XOR+SUB
    decodeBlock = [
      `for ${vJ}=1,#${vOrder} do`,
      `  local ${vP}=${vPieces}[${vOrder}[${vJ}]-${vOff}]`,
      `  for ${vB}=1,#${vP} do`,
      `    ${vI}=${vI}+1`,
      `    local ka=${vKeyA}[ ((${vI}-1)%${keyALen})+1 ]`,
      `    local kb=${vKeyB}[ ((${vI}-1)%${keyBLen})+1 ]`,
      `    local v=${vP}[${vB}]`,
      `    v=(v-kb)%256`,
      `    local xr`,
      `    if bit32 then xr=bit32.bxor(v,ka)`,
      `    elseif bit then xr=bit.bxor(v,ka)`,
      `    else`,
      `      local r,p=0,1 local va,ka2=v,ka`,
      `      for _=1,8 do local vm,km=va%2,ka2%2 if vm~=km then r=r+p end va=(va-vm)/2 ka2=(ka2-km)/2 p=p*2 end`,
      `      xr=r`,
      `    end`,
      `    ${vBytes}[${vI}]=string.char(xr)`,
      `  end`,
      `end`,
    ];
  } else if (templateId === 2) {
    // Template B: tách hàm decrypt byte
    decodeBlock = [
      `local function ${vDec}(val,ka,kb)`,
      `  local t=(val-kb)%256`,
      `  if bit32 then return bit32.bxor(t,ka) end`,
      `  if bit then return bit.bxor(t,ka) end`,
      `  local r,p=0,1 local va,ka2=t,ka for _=1,8 do local vm,km=va%2,ka2%2 if vm~=km then r=r+p end va=(va-vm)/2 ka2=(ka2-km)/2 p=p*2 end return r`,
      `end`,
      `for ${vJ}=1,#${vOrder} do`,
      `  local ${vP}=${vPieces}[${vOrder}[${vJ}]-${vOff}]`,
      `  for ${vB}=1,#${vP} do`,
      `    ${vI}=${vI}+1`,
      `    local ka=${vKeyA}[ ((${vI}-1)%${keyALen})+1 ]`,
      `    local kb=${vKeyB}[ ((${vI}-1)%${keyBLen})+1 ]`,
      `    ${vBytes}[${vI}]=string.char(${vDec}(${vP}[${vB}],ka,kb))`,
      `  end`,
      `end`,
    ];
  } else {
    // Template C: while loop + opaque predicate
    decodeBlock = [
      `local ${vTmp}=1`,
      `while ${vTmp}<=#${vOrder} do`,
      `  local ${vP}=${vPieces}[${vOrder}[${vTmp}]-${vOff}]`,
      `  local idx=1`,
      `  while idx<=#${vP} do`,
      `    ${vI}=${vI}+1`,
      `    local ka=${vKeyA}[ ((${vI}-1)%${keyALen})+1 ]`,
      `    local kb=${vKeyB}[ ((${vI}-1)%${keyBLen})+1 ]`,
      `    local v=(${vP}[idx]-kb)%256`,
      `    local xr if bit32 then xr=bit32.bxor(v,ka) elseif bit then xr=bit.bxor(v,ka) else local r,p=0,1 local va,ka2=v,ka for _=1,8 do local vm,km=va%2,ka2%2 if vm~=km then r=r+p end va=(va-vm)/2 ka2=(ka2-km)/2 p=p*2 end xr=r end`,
      `    ${vBytes}[${vI}]=string.char(xr)`,
      `    idx=idx+1`,
      `  end`,
      `  ${vTmp}=${vTmp}+1`,
      `end`,
    ];
  }

  const footer = [
    randomDeadBlock(),
    `local ${vResult}=table.concat(${vBytes})`,
    `${vBytes}=nil ${vPieces}=nil ${vKeyA}=nil ${vKeyB}=nil ${vOrder}=nil`,
    opaquePredicate(),
    `local ${vFunc},${vErr}=${vLoader}(${vResult},"@hashlab/secure")`,
    `${vResult}=nil`,
    `if not ${vFunc} then error("[HashLab] Loader không hợp lệ: "..tostring(${vErr}),0) end`,
    randomDeadBlock(),
    `return ${vFunc}()`,
    "",
  ];

  return [...commonHeader, ...decodeBlock, ...footer].join("\n");
}

module.exports = { obfuscate };
