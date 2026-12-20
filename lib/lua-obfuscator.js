"use strict";

/**
 * HashLab Lua Obfuscator v4 — Hardened Silent
 * Thay v3: bỏ hoàn toàn print, thay bằng dead opaque silent + Notify optional
 *
 * Lớp 1: XOR xoay vòng keyA 24-48 byte
 * Lớp 2: ADD xoay vòng keyB 16-32 byte (mod 256)
 * Lớp 3: Chia 6-10 mảnh, xáo + encode order OFFSET
 * Lớp 4: Wrapper polymorphic 3 template
 * Lớp 5: Anti-hook early capture + opaque predicate
 * Lớp 6: Silent junk — KHÔNG dùng print/warn, chỉ toán tử vô hại
 *
 * Tùy chọn: nếu source có dùng Notify, giữ nguyên; obfuscator không tự spam Notify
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
  const styles = [
    () => `_0x${crypto.randomBytes(3).toString("hex")}`,
    () => `_G${randomHex(4)}${randomInt(0, 9)}`,
    () => `lI${randomHex(2)}${randomInt(10, 99)}`,
    () => `__${randomHex(3)}_${randomInt(100, 999)}`,
    () => `_Q${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
  ];
  return styles[crypto.randomInt(0, styles.length)]();
}

// v4: deadCode SILENT — không print, không warn, không Notify spam
function deadCodeLine() {
  const v = randomVarName();
  const n = randomInt(100, 99999);
  const m = randomInt(2, 9);
  const templates = [
    `local ${v}=${n} if ${v}~=${n + 1} then ${v}=${v}+${m} end`,
    `local ${v}={${randomInt(10,99)},${randomInt(10,99)},${randomInt(10,99)}} if #${v}==999 then local _=${v}[1] end`,
    `local ${v}=${n} repeat ${v}=${v}-1 until ${v}<${n - randomInt(1,3)}`,
    `local ${v}=function(a,b) return a*b+${m} end if ${v}(2,3)==999 then local _=${v}(1,1) end`,
    `local ${v}=${n}*${m} if ${v}~=${n*m+1} then local _=${v}%${m} end`,
  ];
  return templates[crypto.randomInt(0, templates.length)];
}
function deadTableLine() {
  const v = randomVarName();
  const entries = Array.from({length: randomInt(2,6)}, () => `"${randomHex(randomInt(3,7))}"`).join(",");
  return `local ${v}={${entries}} if #${v}==0 then local _=1 end`;
}
function junkFunction() {
  const f = randomVarName();
  const a = randomVarName();
  const b = randomVarName();
  const n = randomInt(1000, 9999);
  return `local function ${f}(${a},${b}) local c=${a}*${n}+${b} if c==${n+1} then return ${b} end return c%${n} end`;
}
function randomDeadBlock() {
  const lines = [];
  const count = randomInt(2,4);
  for (let i=0;i<count;i++) {
    const r = Math.random();
    if (r<0.4) lines.push(deadCodeLine());
    else if (r<0.7) lines.push(deadTableLine());
    else lines.push(junkFunction());
  }
  return lines.join("\n");
}
function opaquePredicate() {
  const v = randomVarName();
  const n = randomInt(50,500);
  const m = n*n+n;
  return `local ${v}=${n}*${n}+${n} if ${v}~=${m} then error("hashlab integrity",0) end`;
}

function obfuscate(source, options={}) {
  const clean = stripComments(String(source??""));
  if (!clean.trim()) throw new Error("Không có nội dung để làm rối.");
  const header = options.header || "HashLab secure loader v4 · silent · không print spam · chỉ giữ comment này";

  const sourceBytes = Buffer.from(clean,"utf8");
  const keyALen = randomInt(24,48);
  const keyBLen = randomInt(16,32);
  const keyA = crypto.randomBytes(keyALen);
  const keyB = crypto.randomBytes(keyBLen);
  const encrypted = Buffer.alloc(sourceBytes.length);
  for (let i=0;i<sourceBytes.length;i++) {
    let b = sourceBytes[i] ^ keyA[i%keyALen];
    b = (b + keyB[i%keyBLen])%256;
    encrypted[i]=b;
  }

  const pieceCount = Math.min(randomInt(6,10), Math.max(3, Math.floor(encrypted.length/24)||3));
  const pieceSize = Math.ceil(encrypted.length/pieceCount);
  const pieces=[];
  for (let i=0;i<pieceCount;i++) {
    const s=i*pieceSize, e=Math.min(s+pieceSize, encrypted.length);
    const bytes=[]; for(let j=s;j<e;j++) bytes.push(encrypted[j]); pieces.push(bytes);
  }
  const shuffledIndices = shuffle(pieces.map((_,i)=>i));
  const stored = shuffledIndices.map(idx=>pieces[idx]);
  const decodeOrder = pieces.map((_,oi)=>shuffledIndices.indexOf(oi)+1);
  const orderOffset = randomInt(300,900);
  const encodedOrder = decodeOrder.map(v=>v+orderOffset);

  const vPieces=randomVarName(), vOrder=randomVarName(), vKeyA=randomVarName(), vKeyB=randomVarName();
  const vBytes=randomVarName(), vResult=randomVarName(), vFunc=randomVarName(), vErr=randomVarName();
  const vLoader=randomVarName(), vI=randomVarName(), vJ=randomVarName(), vP=randomVarName(), vB=randomVarName();
  const vOff=randomVarName(), vDec=randomVarName(), vTmp=randomVarName();

  const piecesLua = stored.map(bytes=>`{${bytes.join(",")}}`).join(",");
  const keyALua = Array.from(keyA).join(",");
  const keyBLua = Array.from(keyB).join(",");

  const templateId = randomInt(1,3);
  const commonHeader = [
    `--[[ ${header.replace(/\]\]/g,"")} ]]`,
    randomDeadBlock(),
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

  let decodeBlock;
  if (templateId===1) {
    decodeBlock=[`for ${vJ}=1,#${vOrder} do`, `  local ${vP}=${vPieces}[${vOrder}[${vJ}]-${vOff}]`, `  for ${vB}=1,#${vP} do`, `    ${vI}=${vI}+1`, `    local ka=${vKeyA}[ ((${vI}-1)%${keyALen})+1 ]`, `    local kb=${vKeyB}[ ((${vI}-1)%${keyBLen})+1 ]`, `    local v=${vP}[${vB}]`, `    v=(v-kb)%256`, `    local xr`, `    if bit32 then xr=bit32.bxor(v,ka)`, `    elseif bit then xr=bit.bxor(v,ka)`, `    else`, `      local r,p=0,1 local va,ka2=v,ka`, `      for _=1,8 do local vm,km=va%2,ka2%2 if vm~=km then r=r+p end va=(va-vm)/2 ka2=(ka2-km)/2 p=p*2 end`, `      xr=r`, `    end`, `    ${vBytes}[${vI}]=string.char(xr)`, `  end`, `end`];
  } else if (templateId===2) {
    decodeBlock=[`local function ${vDec}(val,ka,kb)`, `  local t=(val-kb)%256`, `  if bit32 then return bit32.bxor(t,ka) end`, `  if bit then return bit.bxor(t,ka) end`, `  local r,p=0,1 local va,ka2=t,ka for _=1,8 do local vm,km=va%2,ka2%2 if vm~=km then r=r+p end va=(va-vm)/2 ka2=(ka2-km)/2 p=p*2 end return r`, `end`, `for ${vJ}=1,#${vOrder} do`, `  local ${vP}=${vPieces}[${vOrder}[${vJ}]-${vOff}]`, `  for ${vB}=1,#${vP} do`, `    ${vI}=${vI}+1`, `    local ka=${vKeyA}[ ((${vI}-1)%${keyALen})+1 ]`, `    local kb=${vKeyB}[ ((${vI}-1)%${keyBLen})+1 ]`, `    ${vBytes}[${vI}]=string.char(${vDec}(${vP}[${vB}],ka,kb))`, `  end`, `end`];
  } else {
    decodeBlock=[`local ${vTmp}=1`, `while ${vTmp}<=#${vOrder} do`, `  local ${vP}=${vPieces}[${vOrder}[${vTmp}]-${vOff}]`, `  local idx=1`, `  while idx<=#${vP} do`, `    ${vI}=${vI}+1`, `    local ka=${vKeyA}[ ((${vI}-1)%${keyALen})+1 ]`, `    local kb=${vKeyB}[ ((${vI}-1)%${keyBLen})+1 ]`, `    local v=(${vP}[idx]-kb)%256`, `    local xr if bit32 then xr=bit32.bxor(v,ka) elseif bit then xr=bit.bxor(v,ka) else local r,p=0,1 local va,ka2=v,ka for _=1,8 do local vm,km=va%2,ka2%2 if vm~=km then r=r+p end va=(va-vm)/2 ka2=(ka2-km)/2 p=p*2 end xr=r end`, `    ${vBytes}[${vI}]=string.char(xr)`, `    idx=idx+1`, `  end`, `  ${vTmp}=${vTmp}+1`, `end`];
  }

  const footer=[
    randomDeadBlock(),
    `local ${vResult}=table.concat(${vBytes})`,
    `${vBytes}=nil ${vPieces}=nil ${vKeyA}=nil ${vKeyB}=nil ${vOrder}=nil`,
    opaquePredicate(),
    `local ${vFunc},${vErr}=${vLoader}(${vResult},"@hashlab/secure")`,
    `${vResult}=nil`,
    `if not ${vFunc} then error("[HashLab] Loader không hợp lệ: "..tostring(${vErr}),0) end`,
    randomDeadBlock(),
    `return ${vFunc}()`,
    ""
  ];
  return [...commonHeader,...decodeBlock,...footer].join("\n");
}
module.exports={obfuscate};
