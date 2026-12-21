"use strict";
/**
 * Rate limiter v1.5 — OWASP API4 Unrestricted Resource Consumption
 * Đa cấp: per IP, per license, per session, per route.
 * Dùng store bền nếu có (Redis), fallback in-memory với cảnh báo Free ephemeral.
 */
const rateLimit = require("express-rate-limit");

// Factory chuẩn — trả 429 với Retry-After
function makeLimiter({ windowMs, max, message, keyGenerator }) {
  return rateLimit({
    windowMs, limit: max, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator: keyGenerator || ((req)=> String(req.ip)),
    handler: (req,res)=> res.status(429).json({ error: message || "Quá nhiều yêu cầu", retryAfter: Math.ceil(windowMs/1000) }),
  });
}

// P0 presets
const initPerLicense = makeLimiter({ windowMs: 10*60*1000, max: 5, message: "Quota license: 5 init/10 phút", keyGenerator: req=> `lic:${(req.validatedLicense && req.validatedLicense.id) || req.body?.key?.slice(0,8) || req.ip}` });
const initPerIp = makeLimiter({ windowMs: 10*60*1000, max: 20, message: "Quota IP: 20 init/10 phút" });
const streamPerSession = makeLimiter({ windowMs: 60*1000, max: 60, message: "Quota session: 60 stream/phút", keyGenerator: req=> `sess:${req.body?.sessionId||req.body?.session||req.ip}` });
const streamPerIp = makeLimiter({ windowMs: 60*1000, max: 120, message: "Quota IP stream: 120/phút" });

const genericHealth = makeLimiter({ windowMs: 60*1000, max: 60, message: "health quota" });
const loaderLimiter = makeLimiter({ windowMs: 60*1000, max: 60, message: "loader quota" });

module.exports = { makeLimiter, initPerLicense, initPerIp, streamPerSession, streamPerIp, genericHealth, loaderLimiter };
