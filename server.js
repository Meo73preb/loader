"use strict";

/**
 * HashLab Anti-Crack API — Node.js 20+ / Express 4
 * Express app, tương thích Vercel Functions + PostgreSQL. Local dùng file store.
 *
 * Nguyên tắc: server giữ payload, key và quyết định cấp quyền.
 * Client chỉ gửi key + HWID, nhận từng chunk đã ký.
 */

// Local: đọc .env; Vercel injects deployment environment variables.
require("dotenv").config();
if (process.env.VERCEL) process.env.REQUIRE_ENV_SECRETS = "1";

const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const store = require("./lib/store");
const loader = require("./lib/loader");
const { router: adminRouter } = require("./lib/admin");
const { browserGuard } = require("./lib/browser-guard");

const VERSION = "1.3.0";
const PORT = Number(process.env.PORT || 3000);
const RAW_PUBLIC_URL = (process.env.PUBLIC_URL || "").trim();
const PUBLIC_URL_PLACEHOLDER = /your-service|thay-bang|example\.com/i.test(RAW_PUBLIC_URL);
const PUBLIC_URL = (
  (!PUBLIC_URL_PLACEHOLDER && RAW_PUBLIC_URL) ||
  (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`) ||
  `http://localhost:${PORT}`
).replace(/\/+$/, "");

const storageConfigurationError = process.env.VERCEL && !process.env.DATABASE_URL
  ? new Error("DATABASE_URL is required on Vercel; filesystem storage is ephemeral.")
  : null;
const storeReady = storageConfigurationError ? null : store.load();

const secretStore = require("./lib/secret-store");

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1" || process.env.VERCEL) app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", "data:"],
      },
    },
    crossOriginResourcePolicy: { policy: "same-origin" },
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(express.text({ type: ["text/plain", "application/x-www-form-urlencoded"], limit: "1mb" }));
app.use(async (_req, res, next) => {
  try {
    if (storageConfigurationError) throw storageConfigurationError;
    await storeReady;
    next();
  } catch (error) {
    console.error("[startup]", error.message);
    res.status(503).json({ error: "Storage is not configured. Set DATABASE_URL to a persistent PostgreSQL database." });
  }
});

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
    ...(store.USE_POSTGRES ? { store: store.createRateLimitStore(`api-${limit}-${windowMs}`) } : {}),
    handler: (_req, res) =>
      res.status(429).type("text/plain").send("ok=0\nerror=Quá nhiều yêu cầu. Thử lại sau."),
  });
}

const initLimiter = makeLimiter(30);
const streamLimiter = makeLimiter(120);
const loaderLimiter = makeLimiter(60);

/** Admin login được giới hạn chặt; các route admin khác có hạn mức riêng. */
const loginLimiter = rateLimit({
  windowMs: 5 * 60000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  ...(store.USE_POSTGRES ? { store: store.createRateLimitStore("admin-login") } : {}),
  handler: (_req, res) =>
    res.status(429).json({ error: "Quá nhiều lần đăng nhập. Thử lại sau vài phút." }),
});

const adminLimiter = rateLimit({
  windowMs: 60000,
  limit: 180,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  ...(store.USE_POSTGRES ? { store: store.createRateLimitStore("admin-api") } : {}),
  handler: (_req, res) => res.status(429).json({ error: "Quá nhiều yêu cầu admin." }),
});

app.use((req, res, next) => {
  if (req.headers["x-forwarded-proto"] === "http") {
    return apiError(res, 403, "Bắt buộc sử dụng HTTPS.");
  }
  next();
});

app.get("/health", async (_req, res) => {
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
  <p>License API với rolling SHA-256, protected env và quản trị viên. Payload mặc định:
     payload được cấp sau xác thực key.</p>
  <p>Loader: <code>${PUBLIC_URL}/loader/bootstrap</code></p>
  <a href="/admin">Mở Admin Panel →</a>
  <div class="row"><span>version ${VERSION}</span><span>/health</span><span>/api/init</span><span>/api/stream</span></div>
</main></body></html>`);
});

app.get("/admin", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.type("html").sendFile(path.join(__dirname, "admin", "index.html"));
});

app.get("/admin/admin.js", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.type("application/javascript").sendFile(path.join(__dirname, "admin", "admin.js"));
});

app.use("/admin/api/login", loginLimiter);
app.use("/admin/api", adminLimiter, adminRouter);

app.get("/livekeep", loaderLimiter, (_req, res) => {
  res.type("text/plain").send(`ok=1\nserver=hashlab\nversion=${VERSION}\ntime=${Date.now()}`);
});

// Trình duyệt xem trực tiếp URL loader sẽ nhận trang HTML rác (xem BROWSER_GUARD).
app.use("/loader", browserGuard);

app.get(["/loader/bootstrap", "/loader/bootstrap.lua"], loaderLimiter, async (req, res) => {
  try {
    const origin = `${req.protocol}://${req.get("host")}`.replace(/\/+$/, "");
    const baseUrl = process.env.PUBLIC_URL ? PUBLIC_URL : origin;
    const script = await loader.buildBootstrap(baseUrl);
    res.setHeader("Cache-Control", "no-store");
    res.type("text/plain").send(script);
  } catch (error) {
    console.error("[loader] bootstrap:", error);
    apiError(res, 500, "Không thể tạo bootstrap.");
  }
});

app.post("/api/init", initLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const body = loader.parseBody(req);
  const result = await loader.initSession({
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

app.post("/api/stream", streamLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const body = loader.parseBody(req);
  const result = await loader.streamChunk({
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

async function start() {
  if (storageConfigurationError) throw storageConfigurationError;
  await storeReady;
  if (secretStore.initialAdminKey) {
    console.warn(`[local setup] Admin key (save it now): ${secretStore.initialAdminKey}`);
  }
  if (process.env.SEED_DEMO_KEY === "1" && (await store.getDb()).keys.length === 0) {
    const demo = await store.createKey({ label: "Demo key", maxDevices: 2 });
    await store.audit("system", "key.seed-demo");
    console.log(`[DEMO KEY] ${demo.plaintext}`);
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`HashLab API listening on ${PORT}; storage=${store.USE_POSTGRES ? "postgres" : "local-file"}`);
  });
}

if (require.main === module) {
  start().catch((error) => { console.error("[startup]", error); process.exit(1); });
}

module.exports = app;
