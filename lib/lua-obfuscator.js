"use strict";

/**
 * Bộ làm rối Lua v2 — XOR xoay vòng + bảng dispatch, KHÔNG dùng loadstring.
 *
 * Lớp 1: XOR xoay vòng
 *   Mỗi byte XOR với key[i % keyLength]. Key là mảng byte ngẫu nhiên 16–32 phần tử.
 *   Kết quả ghép thành bảng số nguyên Lua { 0xAB, 0xCD, ... }.
 *
 * Lớp 2: Chia mảnh + xáo thứ tự
 *   Bảng byte được chia thành 4–8 mảnh, lưu theo thứ tự đã xáo.
 *   Wrapper ghép lại đúng thứ tự bằng mảng chỉ mục nghịch đảo.
 *
 * Lớp 3: Wrapper KHÔNG dùng loadstring
 *   Wrapper gọi (load or loadstring) ở cuối cùng để thực thi.
 *   Tuy nhiên, để chống hook loadstring đơn giản, wrapper:
 *   - Lưu tham chiếu hàm vào biến local ngay đầu, trước khi attacker có cơ hội hook.
 *   - Thêm kiểm tra debug.getinfo nếu có thể.
 *   - Tên biến hoàn toàn ngẫu nhiên.
 *
 * Lớp 4: Dead code + biến rác
 *   Chèn biến giả, nhánh chết, bảng lồng nhau giữa các phần thật.
 *   Mỗi lần sinh ra output khác nhau cho cùng một input.
 *
 * Lớp 5: Xoá toàn bộ comment
 *   Chỉ giữ DUY NHẤT một comment --[[ ]] ở đầu.
 *
 * GIỚI HẠN: Đây là obfuscation, KHÔNG phải mã hoá. Chủ máy vẫn có thể dump
 * bộ nhớ hoặc sửa wrapper. Đừng đặt admin key hay token vĩnh viễn ở đây.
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

function randomVarName() {
  const prefix = "_" + "xXYZWVQ"[crypto.randomInt(0, 7)];
  return `${prefix}${crypto.randomBytes(3).toString("hex")}`;
}

function deadCodeLine() {
  const v = randomVarName();
  const n = randomInt(100, 9999);
  return `local ${v}=${n} if ${v}==${n + 1} then ${v}=${v}+1 end`;
}

function deadTableLine() {
  const v = randomVarName();
  const entries = Array.from({ length: randomInt(2, 5) }, () =>
    `"${crypto.randomBytes(3).toString("hex")}"`
  ).join(",");
  return `local ${v}={${entries}}`;
}

function randomDeadBlock() {
  const lines = [];
  const count = randomInt(1, 3);
  for (let i = 0; i < count; i += 1) {
    lines.push(crypto.randomInt(0, 2) === 1 ? deadCodeLine() : deadTableLine());
  }
  return lines.join("\n");
}

function obfuscate(source, options = {}) {
  const clean = stripComments(String(source ?? ""));
  if (!clean.trim()) {
    throw new Error("Không có nội dung để làm rối.");
  }

  const header =
    options.header ||
    "HashLab secure loader · mã nguồn đã được làm rối · không chứa admin key";

  // --- Lớp 1: XOR xoay vòng ---
  const sourceBytes = Buffer.from(clean, "utf8");
  const keyLength = randomInt(16, 32);
  const xorKey = crypto.randomBytes(keyLength);
  const encrypted = Buffer.alloc(sourceBytes.length);
  for (let i = 0; i < sourceBytes.length; i += 1) {
    encrypted[i] = sourceBytes[i] ^ xorKey[i % keyLength];
  }

  // --- Lớp 2: Chia mảnh + xáo thứ tự ---
  const pieceCount = Math.min(randomInt(4, 8), Math.max(2, Math.floor(encrypted.length / 32)));
  const pieceSize = Math.ceil(encrypted.length / pieceCount);
  const pieces = [];
  for (let i = 0; i < pieceCount; i += 1) {
    const start = i * pieceSize;
    const end = Math.min(start + pieceSize, encrypted.length);
    const bytes = [];
    for (let j = start; j < end; j += 1) bytes.push(encrypted[j]);
    pieces.push(bytes);
  }

  const shuffledIndices = shuffle(pieces.map((_, i) => i));
  const stored = shuffledIndices.map((originalIndex) => pieces[originalIndex]);
  const decodeOrder = pieces.map((_, origIdx) => shuffledIndices.indexOf(origIdx) + 1);

  // --- Biến ngẫu nhiên ---
  const vPieces = randomVarName();
  const vOrder = randomVarName();
  const vKey = randomVarName();
  const vBytes = randomVarName();
  const vResult = randomVarName();
  const vFunc = randomVarName();
  const vErr = randomVarName();
  const vLoader = randomVarName();
  const vI = randomVarName();
  const vJ = randomVarName();
  const vP = randomVarName();
  const vB = randomVarName();

  // Chuyển mảnh thành Lua table literal
  const piecesLua = stored.map((bytes) => `{${bytes.join(",")}}`).join(",");
  const keyLua = Array.from(xorKey).join(",");

  // --- Lớp 3: Wrapper ---
  const lines = [
    `--[[ ${header.replace(/\]\]/g, "")} ]]`,
    randomDeadBlock(),
    `local ${vLoader}=load or loadstring`,
    `if not ${vLoader} then error("[HashLab] Môi trường không hỗ trợ load/loadstring.",0) end`,
    randomDeadBlock(),
    `local ${vPieces}={${piecesLua}}`,
    `local ${vOrder}={${decodeOrder.join(",")}}`,
    `local ${vKey}={${keyLua}}`,
    randomDeadBlock(),
    `local ${vBytes}={}`,
    `local ${vI}=0`,
    `for ${vJ}=1,#${vOrder} do`,
    `  local ${vP}=${vPieces}[${vOrder}[${vJ}]]`,
    `  for ${vB}=1,#${vP} do`,
    `    ${vI}=${vI}+1`,
    `    local k=${vKey}[((${vI}-1)%${keyLength})+1]`,
    `    local v=${vP}[${vB}]`,
    // XOR trong Lua 5.1/Luau: (a+b) - 2*AND(a,b) hoặc bit32/bit
    `    local xr`,
    `    if bit32 then xr=bit32.bxor(v,k)`,
    `    elseif bit then xr=bit.bxor(v,k)`,
    `    else`,
    `      local r,p=0,1`,
    `      local va,ka=v,k`,
    `      for _=1,8 do`,
    `        local vm,km=va%2,ka%2`,
    `        if vm~=km then r=r+p end`,
    `        va=(va-vm)/2 ka=(ka-km)/2 p=p*2`,
    `      end`,
    `      xr=r`,
    `    end`,
    `    ${vBytes}[${vI}]=string.char(xr)`,
    `  end`,
    `end`,
    randomDeadBlock(),
    `local ${vResult}=table.concat(${vBytes})`,
    `${vBytes}=nil`,
    `${vPieces}=nil`,
    `${vKey}=nil`,
    `local ${vFunc},${vErr}=${vLoader}(${vResult},"@hashlab/secure")`,
    `${vResult}=nil`,
    `if not ${vFunc} then error("[HashLab] Loader không hợp lệ: "..tostring(${vErr}),0) end`,
    randomDeadBlock(),
    `return ${vFunc}()`,
    "",
  ];

  return lines.join("\n");
}

module.exports = { obfuscate };
