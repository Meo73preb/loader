"use strict";

/**
 * HashLab Anti-Crack API — Node.js 20+ / Express 5
 * Render-ready · Hardened v1.4.1
 *
 * Nguyên tắc: server giữ payload, key và quyết định cấp quyền.
 * Client chỉ gửi key + HWID, nhận từng chunk đã ký.
 */

require("dotenv").config();

const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const store = require("./lib/store");
const security = require("./lib/security");
const loader = require("./lib/loader");
const { router: adminRouter } = require("./lib/admin");
const { browserGuard } = require("./lib/browser-guard");

const VERSION = "1.4.1";
const PORT = Number(process.env.PORT || 3000);
const RAW_PUBLIC_URL = (process.env.PUBLIC_URL || "").trim();
const PUBLIC_URL_PLACEHOLDER = /your-service|thay-bang|example\.com/i.test(RAW_PUBLIC_URL);
const PUBLIC_URL = (
  (!PUBLIC_URL_PLACEHOLDER && RAW_PUBLIC_URL) ||
  process.env.REPLIT_DEV_DOMAIN && `https://${process.env.REPLIT_DEV_DOMAIN}` ||
  process.env.REPL_SLUG && process.env.REPL_OWNER &&
    `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co` ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://localhost:${PORT}`
).replace(/\/+$/, "");
const SELF_PING_MS = Number(process.env.SELF_PING_MS || 300000);
const OBFUSCATE_LOADER = process.env.OBFUSCATE_LOADER !== "0";

store.load();

const secretInfo = security.SECRET_STATUS;
const secretStore = require("./lib/secret-store");

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

// --- Security headers ---
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginEmbedderPolicy: false,
    hsts: process.env.NODE_ENV === "production" ? { maxAge: 15552000, includeSubDomains: true } : false,
  }),
);
app.use(helmet.noSniff());
app.use(helmet.frameguard({ action: "deny" }));

app.use(express.json({ limit: "1mb" }));
app.use(express.text({ type: ["text/plain", "application/x-www-form-urlencoded"], limit: "1mb" }));

function wantsJson(req) {
  return (
    req.is("application/json") === "application/json" ||
    String(req.headers.accept || "").includes("application/json")
  );
}

function apiError(res, status, message) {
  res.status(status).type("text/plain").send(`ok=0\nerror=${String(message).replace(/\n/g, " ")}`);
}

function makeLimiter(limit, windowMs = 60000) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).type("text/plain").send("ok=0\nerror=Quá nhiều yêu cầu. Thử lại sau."),
  });
}

const healthLimiter = makeLimiter(60, 60000);
const initLimiter = makeLimiter(30);
const streamLimiter = makeLimiter(120);
const loaderLimiter = makeLimiter(60);

const loginLimiter = rateLimit({
  windowMs: 5 * 60000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (_req, res) =>
    res.status(429).json({ error: "Quá nhiều lần đăng nhập. Thử lại sau vài phút." }),
});

const adminLimiter = rateLimit({
  windowMs: 60000,
  limit: 180,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: "Quá nhiều yêu cầu admin." }),
});

// --- HTTPS enforcement: chỉ bắt buộc khi production và không phải localhost ---
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== "production") return next();
  const host = String(req.get("host") || "");
  const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.startsWith("::1");
  if (isLocal) return next();
  if (req.headers["x-forwarded-proto"] === "http") {
    return apiError(res, 403, "Bắt buộc sử dụng HTTPS.");
  }
  next();
});

// --- Health: minimal info, no leaks ---
app.get("/health", healthLimiter, (_req, res) => {
  res.json({
    ok: true,
    service: "hashlab-anticrack",
    version: VERSION,
    time: new Date().toISOString(),
  });
});

app.get("/robots.txt", (_req, res) => {
  res.type("text/plain").send("User-agent: *\nDisallow: /\n");
});

app.get("/", (_req, res) => {
  // Ẩn defaultFile trong trang công khai — chỉ hiện loader URL chung
  res.type("html").send(`<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HashLab Anti-Crack API</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#071b12;color:#f2f0e8;
       font-family:ui-sans-serif,system-ui,sans-serif}
  main{width:min(680px,92vw);border:1px solid #244332;border-radius:24px;padding:32px;background:#0c2a1c}
  .tag{display:inline-flex;align-items:center;gap:8px;border:1px solid #c9f45b44;color:#c9f45b;
       border-radius:999px;padding:6px 12px;font-size:11px;letter-spacing:.12em;text-transform:uppercase}
  h1{font-size:34px;letter-spacing:-.04em;margin:18px 0 8px} p{color:#ffffff88;line-height:1.7;font-size:14px}
  code{background:#ffffff0d;border:1px solid #ffffff14;border-radius:6px;padding:2px 6px;font-size:12px;color:#c9f45b}
  a{color:#071b12;background:#c9f45b;padding:10px 16px;border-radius:999px;text-decoration:none;
    font-weight:700;font-size:13px;display:inline-block;margin-top:18px}
  .row{display:flex;gap:20px;flex-wrap:wrap;margin-top:18px;font-size:11px;color:#ffffff55}
</style></head>
<body><main>
  <span class="tag">● API đang chạy</span>
  <h1>HashLab Anti-Crack</h1>
  <p>License API với rolling SHA-256, protected env và quản trị viên.</p>
  <p>Loader: <code>${PUBLIC_URL}/loader/bootstrap</code></p>
  <a href="/admin">Mở Admin Panel →</a>
  <div class="row"><span>version ${VERSION}</span><span>/health</span><span>/api/init</span><span>/api/stream</span></div>
</main></body></html>`);
});

app.get("/admin", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  res.type("html").sendFile(path.join(__dirname, "admin", "index.html"));
});

app.use("/admin/api/login", loginLimiter);
app.use("/admin/api", adminLimiter, adminRouter);

// livekeep: giữ endpoint cho monitor cũ nhưng không leak version chi tiết
app.get("/livekeep", healthLimiter, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.type("text/plain").send(`ok=1\nserver=hashlab\ntime=${Date.now()}`);
});

// Trình duyệt xem trực tiếp URL loader sẽ nhận trang HTML rác (xem BROWSER_GUARD).
app.use("/loader", browserGuard);

app.get(["/loader/bootstrap", "/loader/bootstrap.lua"], loaderLimiter, (req, res) => {
  try {
    const origin = `${req.protocol}://${req.get("host")}`.replace(/\/+$/, "");
    const baseUrl = process.env.PUBLIC_URL ? PUBLIC_URL : origin;
    const script = loader.buildBootstrap(baseUrl);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.type("text/plain").send(script);
  } catch (error) {
    console.error("[loader] bootstrap:", error);
    apiError(res, 500, "Không thể tạo bootstrap.");
  }
});

app.get("/loader/:file", loaderLimiter, (req, res) => {
  const requested = String(req.params.file || "");
  const normalized = requested.endsWith(".lua") ? requested : `${requested}.lua`;
  const contents = loader.readClientFile(normalized);
  if (!contents) return apiError(res, 404, "File loader không tồn tại.");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.type("text/plain").send(contents);
});

app.post("/api/init", initLimiter, (req, res) => {
  const body = loader.parseBody(req);
  const result = loader.initSession({
    key: body.key,
    hwid: body.hwid || body.device,
    file: body.file,
  });

  if (result.error) {
    return wantsJson(req) ? res.status(result.status).json(result) : apiError(res, result.status, result.error);
  }

  const session = result.session;
  if (wantsJson(req)) {
    return res.json({
      ok: true,
      session: session.id,
      sha: session.dynamicSha,
      file: result.file,
      steps: result.steps,
      chunking: result.mode,
      interval: result.interval,
      expiresIn: result.expiresIn,
    });
  }

  return res
    .type("text/plain")
    .setHeader("Cache-Control", "no-store")
    .send(
      [
        "ok=1",
        `session=${session.id}`,
        `sha=${session.dynamicSha}`,
        `file=${result.file}`,
        `steps=${result.steps}`,
        `chunking=${result.mode}`,
        `interval=${result.interval}`,
        `expires=${result.expiresIn}`,
        "",
      ].join("\n"),
    );
});

app.post("/api/stream", streamLimiter, (req, res) => {
  const body = loader.parseBody(req);
  const result = loader.streamChunk({
    session: body.session,
    sha: body.sha || body.currentSha,
  });

  if (result.error) {
    return wantsJson(req) ? res.status(result.status).json(result) : apiError(res, result.status, result.error);
  }

  if (wantsJson(req)) return res.json(result);

  const meta = [
    "ok=1",
    `percent=${result.percent}`,
    `sig=${result.signature}`,
    `next=${result.next}`,
    `done=${result.done ? 1 : 0}`,
    `file=${result.file}`,
    `step=${result.step}`,
    `total=${result.total}`,
    "",
  ].join("\n");

  return res
    .type("text/plain")
    .setHeader("Cache-Control", "no-store")
    .send(`${meta}@@CHUNK@@\n${result.chunk}`);
});

app.use((req, res) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/loader/")) {
    return apiError(res, 404, "Endpoint không tồn tại.");
  }
  return res.status(404).type("text/plain").send("Not found");
});

app.use((error, _req, res, _next) => {
  console.error("[server]", error);
  return res.status(500).json({ error: "Lỗi máy chủ nội bộ." });
});

if (process.env.SEED_DEMO_KEY === "1" && store.getDb().keys.length === 0) {
  const demo = store.createKey({ label: "Demo key", maxDevices: 2 });
  store.audit("system", "key.seed-demo");
  console.log(`\n[DEMO KEY] ${demo.plaintext}  ← dùng để thử loader (xoá key này sau khi test — không dùng production)`);
  console.log("[SECURITY] DEMO KEY chỉ tồn tại khi SEED_DEMO_KEY=1 và sẽ tự xoá khi bạn tắt biến này.");
}

app.listen(PORT, () => {
  const db = store.getDb();
  console.log("─".repeat(58));
  console.log(`  HashLab Anti-Crack API v${VERSION} · hardened`);
  console.log(`  Local:  http://localhost:${PORT}`);
  console.log(`  Public: ${PUBLIC_URL}`);
  console.log(`  Admin:  ${PUBLIC_URL}/admin`);
  console.log(`  Loader: ${PUBLIC_URL}/loader/bootstrap`);
  console.log(`  File mặc định: ${db.settings.defaultFile} · keys: ${db.keys.length}`);
  console.log(`  Dữ liệu: ${store.DATA_DIR}`);
  console.log(`  ADMIN_KEY_SHA256: ${security.ADMIN_KEY_SHA256 ? "đã cấu hình ✓" : "CHƯA CÓ — xem Logs/SETUP file"}`);
  console.log(`  Chế độ bí mật: ${secretInfo.mode}${secretInfo.strict ? " (strict)" : ""}`);
  console.log(`  Obfuscate: ${OBFUSCATE_LOADER ? "ON (v3 hardened)" : "OFF"}`);
  console.log("─".repeat(58));

  for (const warning of secretInfo.warnings) console.warn(`[setup] ${warning}`);

  if (secretStore.initialAdminKey) {
    console.log("");
    console.log("╔══════════════════════════════════════════════════════════════╗");
    console.log("║  ADMIN KEY ĐƯỢC SINH TỰ ĐỘNG — CHỈ HIỆN Lần ĐẦU (v1.4)      ║");
    console.log("╚══════════════════════════════════════════════════════════════╝");
    console.log(`  Admin key: ${secretStore.initialAdminKey}`);
    console.log("  Đăng nhập tại /admin. File: data/SETUP_ADMIN_KEY.txt (chmod 600)");
    console.log("  Production: đặt ADMIN_KEY_SHA256 rồi set REQUIRE_ENV_SECRETS=1 và xoá file.");
    console.log("  ⚠ Không commit file này, không chia sẻ log công khai.");
    console.log("");
  } else if (secretInfo.adminSetupFile) {
    console.log("");
    console.log("[setup] Admin key đã được sinh tự động ở lần chạy trước.");
    console.log(`[setup] Xem file: ${secretInfo.adminSetupFile}`);
    console.log("[setup] Sau khi đăng nhập, nên chuyển sang ADMIN_KEY_SHA256 trong Render Environment.");
    console.log("");
  }

  if (!process.env.DISABLE_SELF_PING) {
    const ping = async () => {
      try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 8000);
        const response = await fetch(`${PUBLIC_URL}/health`, { method: "GET", signal: controller.signal });
        clearTimeout(t);
        console.log(`[keepalive] ${response.status} · ${new Date().toISOString()}`);
      } catch (error) {
        console.warn(`[keepalive] thất bại: ${error.message}`);
      }
    };
    setTimeout(ping, 15000).unref();
    setInterval(ping, SELF_PING_MS).unref();
    console.log(`  Self-ping: mỗi ${Math.round(SELF_PING_MS / 60000)} phút (${PUBLIC_URL}/health)`);
  }
});
