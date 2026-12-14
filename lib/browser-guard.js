"use strict";

/**
 * Chặn người dùng trình duyệt xem trực tiếp loader.
 *
 * - Mặc định ("on"): chỉ chặn request giống điều hướng tài liệu của trình duyệt
 *   (Sec-Fetch-Dest: document/iframe, Sec-Fetch-Mode: navigate, hoặc
 *   User-Agent trình duyệt + Accept: text/html).
 * - "strict": mọi User-Agent trình duyệt đều nhận trang rác.
 * - "off": trả Lua như bình thường (dùng khi debug).
 *
 * Executor / Roblox HttpGet / curl / http_request gửi UA không phải trình duyệt
 * (hoặc không có Sec-Fetch-*) nên vẫn nhận Lua. Nếu executor của bạn dùng UA
 * giống Chrome, hãy đặt BROWSER_GUARD=off hoặc thêm tên UA vào CLIENT_UA_ALLOWLIST.
 *
 * Đây KHÔNG phải ranh giới bảo mật: UA và header đều có thể bị giả.
 */

const { buildDecoyHtml } = require("./decoy");

const MODE = (process.env.BROWSER_GUARD || "on").trim().toLowerCase();
const BROWSER_UA =
  /(?:Mozilla\/|Chrome\/|Chromium\/|CriOS\/|Firefox\/|FxiOS\/|Safari\/|Edg\/|OPR\/|SamsungBrowser\/|AppleWebKit\/)/i;
const CLIENT_UA =
  /(?:Roblox|WinInet|Synapse|ScriptWare|Synapse|Krnl|Fluxus|Delta|Arceus|Hydroxide|Wave|Electron|HttpClient|okhttp|Dart|curl\/|Wget\/|python-|Go-http-client|node-fetch|undici|LuaSocket|axios|Postman|Insomnia)/i;

function extraAllowPattern() {
  const list = String(process.env.CLIENT_UA_ALLOWLIST || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (!list.length) return null;
  const escaped = list.map((entry) => entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(?:${escaped.join("|")})`, "i");
}

const EXTRA_ALLOW = extraAllowPattern();

function isBrowserProbe(req) {
  if (MODE === "off") return false;

  const headers = req.headers || {};
  const userAgent = String(headers["user-agent"] || "");
  if (!userAgent) return false;
  if (!BROWSER_UA.test(userAgent)) return false;
  if (CLIENT_UA.test(userAgent)) return false;
  if (EXTRA_ALLOW && EXTRA_ALLOW.test(userAgent)) return false;

  const destination = String(headers["sec-fetch-dest"] || "").toLowerCase();
  const mode = String(headers["sec-fetch-mode"] || "").toLowerCase();
  const accept = String(headers.accept || "").toLowerCase();

  if (MODE === "strict") return true;
  if (destination === "document" || destination === "iframe" || destination === "embed" || destination === "object") {
    return true;
  }
  if (mode === "navigate") return true;
  return accept.includes("text/html");
}

function sendDecoy(res) {
  res.status(200);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "User-Agent, Accept, Sec-Fetch-Dest, Sec-Fetch-Mode");
  res.send(buildDecoyHtml());
}

/** Middleware gắn vào /loader/*. */
function browserGuard(req, res, next) {
  if (isBrowserProbe(req)) return sendDecoy(res);
  return next();
}

module.exports = { browserGuard, isBrowserProbe, guardMode: MODE, sendDecoy };
