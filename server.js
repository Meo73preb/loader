"use strict";
/**
 * HashLab Anti-Crack API v1.5 — Defensive Hardening
 * Thực hiện đầy đủ kế hoạch phòng thủ §1-§8
 * - P0: session 128-bit TTL/scope/quota + nonce/seq atomic + allowlist + rate limit + size + revoke
 * - P1: HMAC/ed25519 server-only, pin commit, log redact
 * - P2: HTTPS-only, validation, idempotency, Render Free storage warning
 * Không bypass anti-cheat / executor / RemoteEvent / ToS
 */
require("dotenv").config();
const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");

const store = require("./lib/store");
const security = require("./lib/security");
const loader = require("./lib/loader"); // legacy fallback
const sessionMgr = require("./lib/session-manager");
const { isFileAllowed } = require("./lib/allowlist");
const { validateInitBody, validateStreamBody, checkContentType } = require("./lib/validation");
const { auditLicense } = require("./lib/audit");
const rate = require("./lib/rate-limiter");
const { browserGuard } = require("./lib/browser-guard");
const { router: adminRouter } = require("./lib/admin");

const VERSION = "1.5.0";
const PORT = Number(process.env.PORT || 3000);
const RAW_PUBLIC_URL = (process.env.PUBLIC_URL || "").trim();
const PLACEHOLDER = /your-service|thay-bang|example\\.com/i.test(RAW_PUBLIC_URL);
const PUBLIC_URL = (
  (!PLACEHOLDER && RAW_PUBLIC_URL) ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://localhost:${PORT}`
).replace(/\/+$/, "");
const OBFUSCATE_LOADER = process.env.OBFUSCATE_LOADER !== "0";

store.load();
const secretInfo = security.SECRET_STATUS;
const secretStore = require("./lib/secret-store");

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

// Security headers — OWASP Secure Headers
app.use(helmet({
  contentSecurityPolicy: { directives: { defaultSrc:["'self'"], scriptSrc:["'self'","'unsafe-inline'"], styleSrc:["'self'","'unsafe-inline'"], imgSrc:["'self'","data:"], connectSrc:["'self'"], fontSrc:["'self'","data:"], objectSrc:["'none'"], baseUri:["'self'"], frameAncestors:["'none'"] } },
  crossOriginResourcePolicy:{policy:"cross-origin"}, crossOriginEmbedderPolicy:false,
  hsts: process.env.NODE_ENV==="production" ? {maxAge:15552000, includeSubDomains:true} : false,
}));
app.use(helmet.noSniff());
app.use(helmet.frameguard({action:"deny"}));

// Body limits — P2: giới hạn 1MB, check Content-Length sớm
app.use(express.json({ limit: "1mb" }));
app.use(express.text({ type: ["text/plain","application/x-www-form-urlencoded"], limit: "1mb" }));
app.use((req,res,next)=>{
  const len = Number(req.headers["content-length"]||0);
  if (len > 1_000_000) return res.status(413).json({error:"payload_too_large max 1MB"});
  next();
});

function wantsJson(req){ return req.is("application/json")==="application/json" || String(req.headers.accept||"").includes("application/json"); }
function apiError(res,status,msg){ res.status(status).type("text/plain").send(`ok=0\nerror=${String(msg).replace(/\n/g," ")}`); }

// Rate limiters đa cấp — OWASP API4
const healthLimiter = rate.genericHealth;
const initLimiter = rate.makeLimiter({windowMs:60000, max:30, message:"init quota 30/phút"});
const streamLimiter = rate.makeLimiter({windowMs:60000, max:120, message:"stream quota 120/phút"});

// HTTPS-only — chỉ enforce production, cho phép localhost
app.use((req,res,next)=>{
  if (process.env.NODE_ENV!=="production") return next();
  const host = String(req.get("host")||"");
  if (host.startsWith("localhost")||host.startsWith("127.0.0.1")||host.startsWith("::1")) return next();
  if (req.headers["x-forwarded-proto"]==="http") return apiError(res,403,"HTTPS-only");
  next();
});

// Health minimal — không lộ defaultFile/sessions
app.get("/health", healthLimiter, (req,res)=>{
  res.json({ok:true, service:"hashlab-anticrack", version:VERSION, time:new Date().toISOString()});
});
app.get("/robots.txt",(req,res)=> res.type("text/plain").send("User-agent: *\nDisallow: /\n"));
app.get("/",(req,res)=>{
  res.type("html").send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HashLab v1.5</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#071b12;color:#f2f0e8;font-family:ui-sans-serif,system-ui}main{width:min(680px,92vw);border:1px solid #244332;border-radius:24px;padding:32px;background:#0c2a1c}.tag{border:1px solid #c9f45b44;color:#c9f45b;border-radius:999px;padding:6px 12px;font-size:11px;letter-spacing:.12em;text-transform:uppercase}h1{font-size:34px;margin:18px 0 8px}p{color:#ffffff88;line-height:1.7}code{background:#ffffff0d;border:1px solid #ffffff14;border-radius:6px;padding:2px 6px;color:#c9f45b}a{color:#071b12;background:#c9f45b;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block;margin-top:18px}.row{display:flex;gap:20px;flex-wrap:wrap;margin-top:18px;font-size:11px;color:#ffffff55}</style></head><body><main><span class="tag">● API v1.5 defensive</span><h1>HashLab Anti-Crack v1.5</h1><p>License API — session 128-bit, nonce một lần, allowlist file/version, revoke tức thì. <b>Render Free chỉ để thử nghiệm</b>: session mất khi idle/restart.</p><p>Loader: <code>${PUBLIC_URL}/loader/bootstrap</code></p><a href="/admin">Admin Panel →</a><div class="row"><span>version ${VERSION}</span><span>/health</span><span>/api/init</span><span>/api/stream</span></div></main></body></html>`);
});
app.get("/admin",(req,res)=>{ res.setHeader("Cache-Control","no-store"); res.setHeader("X-Frame-Options","DENY"); res.type("html").sendFile(path.join(__dirname,"admin","index.html")); });

// Admin với revoke mới
const loginLimiter = rate.makeLimiter({windowMs:5*60*1000, max:8, message:"login quota 8/5p"});
const adminLimiter = rate.makeLimiter({windowMs:60*1000, max:180, message:"admin quota 180/p"});
app.use("/admin/api/login", loginLimiter);
app.use("/admin/api", adminLimiter, adminRouter);

// livekeep minimal
app.get("/livekeep", healthLimiter, (req,res)=>{ res.setHeader("Cache-Control","no-store"); res.type("text/plain").send(`ok=1\nserver=hashlab\ntime=${Date.now()}`); });

// Loader guard
app.use("/loader", browserGuard);
app.get(["/loader/bootstrap","/loader/bootstrap.lua"], rate.loaderLimiter, (req,res)=>{
  try{
    const origin = `${req.protocol}://${req.get("host")}`.replace(/\/+$/,"");
    const baseUrl = process.env.PUBLIC_URL ? PUBLIC_URL : origin;
    const script = loader.buildBootstrap(baseUrl);
    res.setHeader("Cache-Control","no-store"); res.setHeader("X-Content-Type-Options","nosniff");
    res.type("text/plain").send(script);
  }catch(e){ console.error("[loader]",e); apiError(res,500,"Không thể tạo bootstrap."); }
});
app.get("/loader/:file", rate.loaderLimiter, (req,res)=>{
  const name = String(req.params.file||"");
  const norm = name.endsWith(".lua")?name:`${name}.lua`;
  const c = loader.readClientFile(norm);
  if(!c) return apiError(res,404,"File loader không tồn tại.");
  res.setHeader("Cache-Control","no-store"); res.type("text/plain").send(c);
});

// ===== P0: /api/init — cấp session =====
app.post("/api/init", initLimiter, (req,res)=>{
  const ct = checkContentType(req,"application/json");
  if(!ct.ok) return wantsJson(req)? res.status(400).json({error:ct.error}) : apiError(res,400,ct.error);

  // Parse body linh hoạt (json hoặc text)
  let body = req.body;
  if (typeof body==="string" || Buffer.isBuffer(body)) body = loader.parseBody(req);
  // validate schema
  const v = validateInitBody(body);
  if(!v.ok) return wantsJson(req)? res.status(400).json({error:v.error}) : apiError(res,400,v.error);
  const { key, file, version, hwid } = v.data;

  // Idempotency-Key header
  const idempotencyKey = String(req.headers["idempotency-key"]||"").slice(0,64) || null;

  // Xác thực license — key có thể là key thô hoặc bearer token (nếu sau này dùng JWT)
  const license = store.findKeyByHash(security.hashUserKey(key));
  const usable = store.keyIsUsable(license);
  if (usable) {
    auditLicense("init.denied",{licenseId: license?license.id:null, file, version, ip:req.ip, result: usable});
    return wantsJson(req)? res.status(401).json({error: usable, code:"license_invalid"}) : apiError(res,401,usable);
  }
  // Threat model: HWID là tín hiệu yếu — chỉ log, không cho qua nếu thiếu cũng không tăng trust
  // unknown-device vẫn cho init nhưng audit cảnh báo
  if (!hwid || hwid==="unknown-device" || hwid.length<4) {
    auditLicense("init.hwid_weak",{licenseId: license.id, file, version, ip:req.ip, result:"hwid_weak unknown-device"});
  } else {
    // bind device nhưng không dùng để bypass revoke/quota
    const bindErr = store.bindDevice(license, security.hashHwid(hwid));
    if (bindErr) return wantsJson(req)? res.status(403).json({error: bindErr}) : apiError(res,403,bindErr);
  }

  // Allowlist file/version — P0
  const reqFile = file || store.getDb().settings.defaultFile || "example";
  const reqVersion = version || "1.0.0";
  const allow = isFileAllowed(reqFile, reqVersion);
  if (!allow.ok) {
    auditLicense("init.scope_denied",{licenseId: license.id, file:reqFile, version:reqVersion, ip:req.ip, result: allow.reason});
    return wantsJson(req)? res.status(403).json({error: allow.reason, code:"scope_denied"}) : apiError(res,403,allow.reason);
  }

  // Tạo session — P0
  const result = sessionMgr.createSession({ license, file:reqFile, version:reqVersion, ip:req.ip, idempotencyKey });
  if (result.error) {
    const status = result.status || 400;
    return wantsJson(req)? res.status(status).json({error: result.error}) : apiError(res,status,result.error);
  }
  const cv = result.clientView;
  auditLicense("init.ok",{licenseId: license.id, file:reqFile, version:reqVersion, sessionId: cv.sessionId, ip:req.ip, result:"created"});

  if (wantsJson(req)) return res.json({ ok:true, sessionId: cv.sessionId, seq: cv.firstSeq, nonce: cv.firstNonce, ttl: cv.ttl, file: cv.file, version: cv.version, total: cv.total });
  return res.type("text/plain").setHeader("Cache-Control","no-store").send([`ok=1`,`session=${cv.sessionId}`,`seq=${cv.firstSeq}`,`nonce=${cv.firstNonce}`,`ttl=${cv.ttl}`,`file=${cv.file}`,`version=${cv.version}`,`total=${cv.total}`,""].join("\n"));
});

// ===== P0: /api/stream — nonce/seq một lần, atomic =====
app.post("/api/stream", streamLimiter, (req,res)=>{
  let body = req.body;
  if (typeof body==="string" || Buffer.isBuffer(body)) body = loader.parseBody(req);

  // Hỗ trợ cả flow mới (seq+nonce) và legacy (sha) để không gãy client cũ
  const hasNew = body && (body.seq!=null || body.nonce!=null || body.nonce);
  const hasLegacy = body && (body.sha || body.currentSha);

  // Nếu là flow mới — validate chặt
  if (hasNew) {
    const v = validateStreamBody(body);
    if (!v.ok) {
      auditLicense("stream.validation_fail",{ip:req.ip, result:v.error});
      return wantsJson(req)? res.status(400).json({error:v.error, code:"validation_fail"}) : apiError(res,400,v.error);
    }
    const { sessionId, seq, nonce } = v.data;
    const r = sessionMgr.consumeStream({ sessionId, seq, nonce, ip:req.ip });
    if (r.error) {
      const code = r.error.includes("replay")?"replay_detected": r.error.includes("wrong_sequence")?"wrong_sequence": r.error.includes("session")?"session_expired": r.error.includes("revoked")?"license_revoked":"stream_error";
      return wantsJson(req)? res.status(r.status||409).json({error:r.error, code, expectedSeq:r.expectedSeq}) : apiError(res,r.status||409, r.error);
    }
    // Chunk + sig — private key chỉ server
    if (wantsJson(req)) return res.json({ ok:true, seq: r.seq, sig: r.sig, algo: r.algo, chunk: r.chunk, done: r.done, nextSeq: r.nextSeq, nextNonce: r.nextNonce, file: r.file, version: r.version, total: r.total });
    const meta = [`ok=1`,`seq=${r.seq}`,`sig=${r.sig}`,`algo=${r.algo}`,`nextSeq=${r.nextNonce?r.nextSeq:"-"}`,`nextNonce=${r.nextNonce||"-"}`,`done=${r.done?1:0}`,`file=${r.file}`,`version=${r.version}`,`total=${r.total}`,""].join("\n");
    return res.type("text/plain").setHeader("Cache-Control","no-store").send(`${meta}@@CHUNK@@\n${r.chunk}`);
  }

  // Legacy flow — vẫn enforce revoke/TTL/allowlist qua loader nhưng thêm cảnh báo
  if (hasLegacy) {
    const legacy = loader.streamChunk({ session: body.session, sha: body.sha || body.currentSha });
    if (legacy.error) return wantsJson(req)? res.status(legacy.status).json({error: legacy.error}) : apiError(res,legacy.status,legacy.error);
    // Thêm audit cho legacy để theo dõi migration
    auditLicense("stream.legacy_ok",{sessionId: body.session?.slice(0,8), seq: legacy.step, ip:req.ip, result:"legacy"});
    if (wantsJson(req)) return res.json(legacy);
    const meta = [`ok=1`,`percent=${legacy.percent}`,`sig=${legacy.signature}`,`next=${legacy.next}`,`done=${legacy.done?1:0}`,`file=${legacy.file}`,`step=${legacy.step}`,`total=${legacy.total}`,""].join("\n");
    return res.type("text/plain").setHeader("Cache-Control","no-store").send(`${meta}@@CHUNK@@\n${legacy.chunk}`);
  }

  return wantsJson(req)? res.status(400).json({error:"Thiếu seq+nonce hoặc session+sha"}) : apiError(res,400,"Thiếu seq+nonce hoặc session+sha");
});

app.use((req,res)=>{
  if (req.path.startsWith("/api/")||req.path.startsWith("/loader/")) return apiError(res,404,"Endpoint không tồn tại.");
  return res.status(404).type("text/plain").send("Not found");
});
app.use((err,req,res,next)=>{ console.error("[server]",err); res.status(500).json({error:"Lỗi máy chủ nội bộ."}); });

if (process.env.SEED_DEMO_KEY==="1" && store.getDb().keys.length===0){
  const demo = store.createKey({label:"Demo key", maxDevices:2});
  store.audit("system","key.seed-demo");
  console.log(`\n[DEMO KEY] ${demo.plaintext} ← chỉ thử, xoá sau test`);
}

app.listen(PORT,()=>{
  const db=store.getDb();
  console.log("─".repeat(64));
  console.log(`  HashLab v${VERSION} defensive — P0/P1/P2`);
  console.log(`  Local: http://localhost:${PORT}`);
  console.log(`  Public: ${PUBLIC_URL}`);
  console.log(`  Admin: ${PUBLIC_URL}/admin`);
  console.log(`  Loader: ${PUBLIC_URL}/loader/bootstrap`);
  console.log(`  DB: ${store.DATA_DIR} (Free: ephemeral — mất khi idle/restart)`);
  console.log(`  Sessions: ${sessionMgr.getSessionCount()} · Keys: ${db.keys.length} · Revoked: ${db.revokedLicenses?.length||0}`);
  console.log(`  SIGN_MODE: ${process.env.SIGN_MODE||"hmac-sha256"} (private key chỉ server)`);
  console.log("─".repeat(64));
  for(const w of secretInfo.warnings) console.warn(`[setup] ${w}`);
  if(secretStore.initialAdminKey){
    console.log("\n╔══════════════════════════════════════════════════════╗");
    console.log("║  ADMIN KEY TỰ SINH — CHỈ HIỆN LẦN ĐẦU               ║");
    console.log("╚══════════════════════════════════════════════════════╝");
    console.log(`  ${secretStore.initialAdminKey}`);
    console.log("  Đăng nhập /admin → đặt ADMIN_KEY_SHA256 + REQUIRE_ENV_SECRETS=1\n");
  }
});
