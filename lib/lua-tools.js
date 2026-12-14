"use strict";

/**
 * Lua/Luau tooling dùng chung: tokenizer, kiểm tra cân bằng khối,
 * tách payload thành chunk an toàn và bỏ comment.
 *
 * Mục tiêu: KHÔNG BAO GIỜ cắt một function/if/for/while/do/repeat
 * ra khỏi phần còn lại của nó. Nếu không tìm được điểm cắt an toàn,
 * payload được gửi trọn trong một chunk.
 *
 * Đây là heuristic theo token, không phải parser đầy đủ của Luau.
 * Mọi false-positive chỉ làm giảm số chunk (an toàn), không tạo chunk lỗi.
 */

const crypto = require("crypto");

const KEYWORDS = new Set([
  "and", "break", "do", "else", "elseif", "end", "false", "for", "function",
  "goto", "if", "in", "local", "nil", "not", "or", "repeat", "return", "then",
  "true", "until", "while",
]);

const STARTER_KEYWORDS = new Set([
  "local", "function", "if", "for", "while", "repeat", "do", "return", "break", "goto", "continue",
]);

const ENDER_VALUE_KEYWORDS = new Set(["true", "false", "nil"]);

function countNewlines(text) {
  let total = 0;
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 10) total += 1;
  return total;
}

/** Nếu src[pos] bắt đầu long bracket `[=*[` thì trả về số dấu '='. */
function longBracketLevel(src, pos) {
  if (src[pos] !== "[") return -1;
  let cursor = pos + 1;
  let level = 0;
  while (src[cursor] === "=") {
    level += 1;
    cursor += 1;
  }
  return src[cursor] === "[" ? level : -1;
}

function isIdentifierStart(ch) {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}

function isIdentifierPart(ch) {
  return isIdentifierStart(ch) || (ch >= "0" && ch <= "9");
}

const TWO_CHAR_SYMBOLS = new Set([
  "==", "~=", "<=", ">=", "..", "::", "//", "<<", ">>", "+=", "-=", "*=", "/=", "%=", "^=", "->",
]);

const NUMBER_PATTERN =
  /^(?:0[xX][0-9a-fA-F_]+(?:\.[0-9a-fA-F_]*)?(?:[pP][+-]?\d+)?|0[bB][01_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?\d+)?|\.\d[\d_]*(?:[eE][+-]?\d+)?)/;

/** Tokenizer chịu lỗi cho Lua 5.1–5.4 và các cú pháp Luau thường gặp. */
function tokenize(source) {
  const src = String(source ?? "");
  const total = src.length;
  const tokens = [];
  let index = 0;
  let line = 1;

  const push = (type, start, end, startLine) => {
    tokens.push({ type, value: src.slice(start, end), start, end, line: startLine });
  };

  while (index < total) {
    const ch = src[index];

    if (ch === "\n" || ch === " " || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\v") {
      const start = index;
      const startLine = line;
      while (index < total) {
        const c = src[index];
        if (c === "\n") {
          line += 1;
          index += 1;
        } else if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v") {
          index += 1;
        } else {
          break;
        }
      }
      push("space", start, index, startLine);
      continue;
    }

    if (ch === "-" && src[index + 1] === "-") {
      const start = index;
      const startLine = line;
      const level = longBracketLevel(src, index + 2);
      if (level >= 0) {
        const close = "]" + "=".repeat(level) + "]";
        const found = src.indexOf(close, index + 2 + level + 2);
        index = found === -1 ? total : found + close.length;
        line = startLine + countNewlines(src.slice(start, index));
        push("comment", start, index, startLine);
      } else {
        let cursor = index;
        while (cursor < total && src[cursor] !== "\n") cursor += 1;
        index = cursor;
        push("comment", start, index, startLine);
      }
      continue;
    }

    if (ch === "[") {
      const level = longBracketLevel(src, index);
      if (level >= 0) {
        const start = index;
        const startLine = line;
        const close = "]" + "=".repeat(level) + "]";
        const found = src.indexOf(close, index + level + 2);
        index = found === -1 ? total : found + close.length;
        line = startLine + countNewlines(src.slice(start, index));
        push("string", start, index, startLine);
        continue;
      }
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      const start = index;
      const startLine = line;
      const quote = ch;
      index += 1;
      while (index < total) {
        const c = src[index];
        if (c === "\\") {
          if (src[index + 1] === "\n") line += 1;
          index += 2;
          continue;
        }
        if (c === quote) {
          index += 1;
          break;
        }
        if (c === "\n") line += 1;
        index += 1;
      }
      push("string", start, index, startLine);
      continue;
    }

    if ((ch >= "0" && ch <= "9") || (ch === "." && src[index + 1] >= "0" && src[index + 1] <= "9")) {
      const match = src.slice(index).match(NUMBER_PATTERN);
      const length = match ? match[0].length : 1;
      push("number", index, index + length, line);
      index += length;
      continue;
    }

    if (isIdentifierStart(ch)) {
      const start = index;
      index += 1;
      while (index < total && isIdentifierPart(src[index])) index += 1;
      push("name", start, index, line);
      continue;
    }

    if (src.slice(index, index + 3) === "...") {
      push("symbol", index, index + 3, line);
      index += 3;
      continue;
    }

    const pair = src.slice(index, index + 2);
    if (TWO_CHAR_SYMBOLS.has(pair)) {
      push("symbol", index, index + 2, line);
      index += 2;
      continue;
    }

    push("symbol", index, index + 1, line);
    index += 1;
  }

  return tokens;
}

function isTrivia(token) {
  return token.type === "space" || token.type === "comment";
}

/** Bỏ toàn bộ comment (ngắn và dài), giữ nguyên phần code còn lại. */
function stripComments(source) {
  const src = String(source ?? "");
  let output = "";
  let cursor = 0;
  for (const token of tokenize(src)) {
    if (token.type !== "comment") continue;
    output += src.slice(cursor, token.start);
    output += token.value.includes("\n") ? "\n" : " ";
    cursor = token.end;
  }
  output += src.slice(cursor);
  return output;
}

function createMachine() {
  const stack = [];
  const brackets = [];
  let error = null;

  const fail = (reason, line) => {
    if (!error) error = { reason, line };
  };

  return {
    feed(token) {
      if (error) return;

      if (token.type === "name") {
        switch (token.value) {
          case "function":
            stack.push({ type: "function", line: token.line });
            break;
          case "if":
            stack.push({ type: "if", line: token.line });
            break;
          case "for":
            stack.push({ type: "for", awaitingDo: true, line: token.line });
            break;
          case "while":
            stack.push({ type: "while", awaitingDo: true, line: token.line });
            break;
          case "do": {
            const top = stack[stack.length - 1];
            if (top && (top.type === "for" || top.type === "while") && top.awaitingDo) {
              top.awaitingDo = false;
            } else {
              stack.push({ type: "do", line: token.line });
            }
            break;
          }
          case "repeat":
            stack.push({ type: "repeat", line: token.line });
            break;
          case "until": {
            const top = stack.pop();
            if (!top || top.type !== "repeat") fail("'until' không khớp với 'repeat'", token.line);
            break;
          }
          case "end": {
            const top = stack.pop();
            if (!top) fail("'end' thừa", token.line);
            else if (top.type === "repeat") {
              fail(`'end' không khớp với 'repeat' mở ở dòng ${top.line}`, token.line);
            }
            break;
          }
          default:
            break;
        }
        return;
      }

      if (token.type === "symbol") {
        const value = token.value;
        if (value === "(" || value === "[" || value === "{") {
          brackets.push({ value, line: token.line });
        } else if (value === ")" || value === "]" || value === "}") {
          const expected = { ")": "(", "]": "[", "}": "{" }[value];
          const open = brackets.pop();
          if (!open || open.value !== expected) fail(`Ngoặc '${value}' không khớp`, token.line);
        }
      }
    },

    snapshot() {
      return { depth: stack.length, brackets: brackets.length, error };
    },

    finish() {
      if (error) return { ok: false, reason: error.reason, line: error.line };
      if (stack.length) {
        const top = stack[stack.length - 1];
        return {
          ok: false,
          reason: `Thiếu 'end' cho khối '${top.type}' mở ở dòng ${top.line}`,
          line: top.line,
        };
      }
      if (brackets.length) {
        const open = brackets[brackets.length - 1];
        return { ok: false, reason: `Ngoặc '${open.value}' mở ở dòng ${open.line} chưa đóng`, line: open.line };
      }
      return { ok: true };
    },
  };
}

function balanceTokens(tokens) {
  const machine = createMachine();
  for (const token of tokens) {
    if (isTrivia(token)) continue;
    machine.feed(token);
  }
  return machine.finish();
}

function isStarter(token) {
  if (!token) return false;
  if (token.type === "name") {
    if (STARTER_KEYWORDS.has(token.value)) return true;
    return !KEYWORDS.has(token.value);
  }
  return token.type === "symbol" && token.value === "::";
}

function isEnder(token) {
  if (token.type === "name") {
    if (token.value === "end" || token.value === "until") return true;
    if (ENDER_VALUE_KEYWORDS.has(token.value)) return true;
    return !KEYWORDS.has(token.value);
  }
  if (token.type === "number" || token.type === "string") return true;
  if (token.type === "symbol") {
    return token.value === ")" || token.value === "}" || token.value === "]" || token.value === "...";
  }
  return false;
}

/**
 * Dòng của các khai báo `local` ở cấp cao nhất (depth 0, ngoài mọi khối).
 *
 * Biến local ở cấp này chỉ sống trong chunk đã khai báo nó. Nếu payload
 * được tách thành nhiều chunk, các chunk sau sẽ không thấy biến đó nữa.
 * Vì vậy payload có `local` cấp cao nhất được gửi trọn trong một chunk
 * (trừ khi tác giả dùng marker và tự quản lý trạng thái qua `_M`).
 */
function findRootLocals(tokens) {
  const lines = [];
  const machine = createMachine();
  for (const token of tokens) {
    if (isTrivia(token)) continue;
    const state = machine.snapshot();
    if (!state.error && state.depth === 0 && state.brackets === 0 && token.type === "name" && token.value === "local") {
      lines.push(token.line);
    }
    machine.feed(token);
  }
  return lines;
}

/**
 * Tìm offset kết thúc câu lệnh ở cấp cao nhất (mọi khối và ngoặc đã đóng).
 * Chỉ coi là ranh giới khi token kế tiếp bắt đầu một câu lệnh mới.
 */
function findAutoBoundaries(significant) {
  const machine = createMachine();
  const boundaries = [];

  for (let index = 0; index < significant.length; index += 1) {
    const token = significant[index];
    machine.feed(token);
    const state = machine.snapshot();
    if (state.error) break;
    if (state.depth !== 0 || state.brackets !== 0) continue;
    if (!isEnder(token)) continue;

    const next = significant[index + 1];
    if (!next || next.line <= token.line) continue;
    if (!isStarter(next)) continue;
    boundaries.push(token.end);
  }

  return boundaries;
}

function chooseBoundaries(boundaries, wanted) {
  if (wanted <= 0 || boundaries.length === 0) return [];
  const chosen = [];
  let lastIndex = -1;
  for (let step = 1; step <= wanted; step += 1) {
    let index = Math.round((step * boundaries.length) / (wanted + 1)) - 1;
    if (index <= lastIndex) index = lastIndex + 1;
    if (index >= boundaries.length) break;
    chosen.push(boundaries[index]);
    lastIndex = index;
  }
  return chosen;
}

function mergeUnbalanced(chunks) {
  const merged = [];
  let pending = null;

  for (const chunk of chunks) {
    if (!chunk || !chunk.code.trim()) continue;
    pending = pending
      ? { percent: chunk.percent, code: `${pending.code}\n\n${chunk.code}` }
      : { percent: chunk.percent, code: chunk.code };

    const result = balanceTokens(tokenize(pending.code));
    if (result.ok) {
      merged.push(pending);
      pending = null;
    }
  }

  if (pending) merged.push(pending);
  return merged;
}

function lineStartAt(src, position) {
  return src.lastIndexOf("\n", position - 1) + 1;
}

function lineEndAfter(src, position) {
  const found = src.indexOf("\n", position);
  return found === -1 ? src.length : found + 1;
}

function collectMarkers(src, tokens) {
  const markers = [];
  for (const token of tokens) {
    if (token.type !== "comment" || token.value.includes("\n")) continue;
    const match = token.value.match(/^--@@CHUNK\s+(\d{1,3})\s*$/);
    if (!match) continue;
    const startOfLine = lineStartAt(src, token.start);
    if (src.slice(startOfLine, token.start).trim() !== "") continue;
    markers.push({
      percent: Math.min(100, Math.max(1, Number(match[1]) || 1)),
      start: token.start,
    });
  }
  return markers;
}

function buildMarkerChunks(src, markers) {
  const chunks = [];
  for (let index = 0; index < markers.length; index += 1) {
    const start = lineEndAfter(src, markers[index].start);
    const end =
      index + 1 < markers.length ? lineStartAt(src, markers[index + 1].start) : src.length;
    let code = src.slice(start, end).trim();
    if (index === 0) {
      const prefix = src.slice(0, lineStartAt(src, markers[0].start)).trim();
      if (prefix) code = prefix ? `${prefix}\n${code}`.trim() : code;
    }
    if (code) chunks.push({ percent: markers[index].percent, code });
  }
  return chunks;
}

const planCache = new Map();

function computePlan(source, desiredCount) {
  const src = String(source ?? "").replace(/\r\n/g, "\n");
  const warnings = [];

  if (!src.trim()) {
    return { mode: "empty", balanced: false, warnings: ["Payload rỗng."], chunks: [] };
  }

  const tokens = tokenize(src);
  const significant = tokens.filter((token) => !isTrivia(token));
  const whole = balanceTokens(tokens);
  const markers = collectMarkers(src, tokens);
  const rootLocals = findRootLocals(tokens);
  const wanted = Math.max(1, Number(desiredCount) || 1);

  let chunks = [];
  let mode = "single";

  if (markers.length) {
    const marked = buildMarkerChunks(src, markers);
    if (marked.length) {
      chunks = mergeUnbalanced(marked);
      mode = "markers";
    }
  }

  // Biến `local` cấp cao nhất không sống xuyên chunk. Gửi trọn payload
  // trong một chunk để giữ đúng ngữ nghĩa Lua gốc và tránh lỗi biên dịch.
  if (chunks.length > 1 && rootLocals.length > 0) {
    warnings.push(
      `Payload có ${rootLocals.length} khai báo 'local' cấp cao nhất (dòng ${rootLocals.slice(0, 4).join(", ")}${rootLocals.length > 4 ? "…" : ""}) — gửi trọn trong 1 chunk để giữ nguyên ngữ nghĩa. Dùng _M hoặc biến trong env nếu muốn chia nhiều chunk.`,
    );
    chunks = [{ percent: 100, code: src }];
    mode = "single";
    if (!whole.ok) warnings.push(`Cảnh báo: ${whole.reason}.`);
  } else if (chunks.length) {
    if (chunks.length !== markers.length) {
      warnings.push(
        `Đã gộp một số section marker để mỗi chunk là khối Lua hoàn chỉnh (${markers.length} → ${chunks.length}).`,
      );
    }
    if (!whole.ok) warnings.push(`Cảnh báo: ${whole.reason}.`);
  } else {
    const boundaries = findAutoBoundaries(significant);
    const requested = wanted - 1;
    const use = Math.min(Math.max(0, requested), boundaries.length);
    const chosen = chooseBoundaries(boundaries, use);

    if (chosen.length && rootLocals.length > 0) {
      chunks = []; // để nhánh single bên dưới xử lý
    } else if (chosen.length) {
      const pieces = [];
      let start = 0;
      for (const boundary of chosen) {
        pieces.push(src.slice(start, boundary));
        start = boundary;
      }
      pieces.push(src.slice(start));

      chunks = mergeUnbalanced(pieces.map((code) => ({ percent: 100, code })));
      mode = "auto";
      const count = chunks.length;
      chunks.forEach((chunk, index) => {
        chunk.percent = index === count - 1 ? 100 : Math.max(1, Math.round(((index + 1) / count) * 100));
      });

      warnings.push(
        markers.length
          ? "Marker --@@CHUNK không có nội dung — đã tự chia theo ranh giới khối lệnh."
          : `Không có marker --@@CHUNK: đã tự chia ${count} chunk tại ranh giới khối lệnh.`,
      );
      if (!whole.ok) warnings.push(`Cảnh báo: ${whole.reason}.`);
    }

    if (!chunks.length) {
      chunks = mergeUnbalanced([{ percent: 100, code: src }]);
      mode = "single";
      if (rootLocals.length > 0) {
        warnings.push(
          `Payload có ${rootLocals.length} khai báo 'local' cấp cao nhất (dòng ${rootLocals.slice(0, 4).join(", ")}${rootLocals.length > 4 ? "…" : ""}) — gửi trọn trong 1 chunk để giữ nguyên ngữ nghĩa Lua và tránh cắt giữa function.`,
        );
      } else if (boundaries.length === 0) {
        warnings.push("Payload chỉ có một khối lớn hoặc không có ranh giới an toàn — gửi trọn trong 1 chunk.");
      }
      if (!whole.ok) warnings.push(`Cảnh báo: ${whole.reason}.`);
    }
  }

  chunks = chunks.filter((chunk) => chunk && chunk.code.trim().length > 0);
  if (!chunks.length) {
    return {
      mode: "empty",
      balanced: whole.ok,
      warnings: ["Không có mã thực thi trong payload."],
      chunks: [],
    };
  }

  return { mode, balanced: whole.ok, warnings, chunks };
}

/**
 * Trả về { mode, balanced, warnings, chunks:[{percent, code}] }.
 * Kết quả được cache theo nội dung + số chunk mong muốn.
 */
function planChunks(source, desiredCount = 7) {
  const key = crypto
    .createHash("sha256")
    .update(`${desiredCount}:${String(source ?? "")}`, "utf8")
    .digest("hex");
  if (planCache.has(key)) return planCache.get(key);
  const plan = computePlan(source, desiredCount);
  if (planCache.size >= 64) {
    const oldest = planCache.keys().next().value;
    planCache.delete(oldest);
  }
  planCache.set(key, plan);
  return plan;
}

function summarizePlan(plan) {
  const chunks = (plan.chunks || []).map((chunk, index) => {
    const lines = chunk.code.split("\n");
    return {
      index: index + 1,
      percent: chunk.percent,
      lines: lines.length,
      chars: chunk.code.length,
      preview: lines.slice(0, 2).join(" ").trim().slice(0, 110),
    };
  });
  return {
    mode: plan.mode,
    balanced: plan.balanced,
    chunkCount: chunks.length,
    warnings: plan.warnings || [],
    chunks,
  };
}

module.exports = {
  balanceTokens,
  isEnder,
  isStarter,
  planChunks,
  stripComments,
  summarizePlan,
  tokenize,
};
