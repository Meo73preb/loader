"use strict";
const express = require("express");
const store = require("./store");
const { describeFilePlan } = require("./loader");
const { adminFromRequest, adminIpAllowed, randomKey, signAdminToken, verifyAdminKey } = require("./security");
const router = express.Router();

function adminOnly(req,res,next){
  if(!adminIpAllowed(req)) return res.status(403).json({error:"IP này không nằm trong allowlist."});
  if(!adminFromRequest(req)) return res.status(401).json({error:"Phiên admin không hợp lệ hoặc đã hết hạn."});
  req.adminActor="admin"; return next();
}
function publicKey(r){
  return { id:r.id, label:r.label, hint:r.hint, hash:r.hash, createdAt:r.createdAt, expiresAt:r.expiresAt, banned:r.banned, revoked:!!r.revoked, maxDevices:r.maxDevices, devices:r.devices.length, lastUsedAt:r.lastUsedAt, uses:r.uses||0 };
}

router.post("/login",(req,res)=>{
  if(!adminIpAllowed(req)) return res.status(403).json({error:"IP này không nằm trong allowlist."});
  let ok=false;
  try{ ok=verifyAdminKey(req.body?.adminKey); }catch(e){ console.error("[admin]",e.message); return res.status(500).json({error:"Lỗi xác thực nội bộ."}); }
  if(!ok){ store.audit("unknown","admin.login.failed",req.ip||""); return res.status(401).json({error:"Admin key không đúng."}); }
  const token=signAdminToken(); store.audit("admin","admin.login.ok"); return res.json({token});
});
router.get("/session",adminOnly,(req,res)=>res.json({ok:true}));
router.get("/stats",adminOnly,(req,res)=> res.json({stats:store.stats(), files:store.getDb().files, revoked: store.getDb().revokedLicenses?.length||0, sessions: (()=>{ try{ return require("./session-manager").getSessionCount(); }catch{ return 0; } })() }));
router.get("/keys",adminOnly,(req,res)=> res.json({keys: store.getDb().keys.map(publicKey)}));
router.post("/keys",adminOnly,(req,res)=>{
  const {label,key,maxDevices,days}=req.body||{};
  let expiresAt=null;
  if(days!=null && Number(days)>0) expiresAt=new Date(Date.now()+Number(days)*86400000).toISOString();
  try{
    const {record,plaintext}=store.createKey({label,key: typeof key==="string"&&key.trim()?key:randomKey(), maxDevices, expiresAt});
    store.audit("admin","key.create",`${record.id} ${record.label}`);
    return res.status(201).json({key:publicKey(record), plaintext});
  }catch(e){ return res.status(400).json({error:e.message}); }
});
// P0: revoke / unrevoke
router.post("/keys/:id/revoke", adminOnly, (req,res)=>{
  const { reason } = req.body||{};
  const rec = store.revokeLicense(req.params.id, reason||"leaked");
  if(!rec) return res.status(404).json({error:"Không tìm thấy key."});
  return res.json({key: publicKey(rec), revoked:true});
});
router.post("/keys/:id/unrevoke", adminOnly, (req,res)=>{
  const rec = store.unrevokeLicense(req.params.id);
  if(!rec) return res.status(404).json({error:"Không tìm thấy key."});
  store.audit("admin","license.unrevoke",rec.id);
  return res.json({key: publicKey(rec), revoked:false});
});
router.patch("/keys/:id",adminOnly,(req,res)=>{
  if(typeof req.body?.banned!=="boolean") return res.status(400).json({error:"Cần trường banned (boolean)."});
  const rec=store.banKey(req.params.id, req.body.banned);
  if(!rec) return res.status(404).json({error:"Không tìm thấy key."});
  store.audit("admin", rec.banned?"key.ban":"key.unban", rec.id);
  return res.json({key: publicKey(rec)});
});
router.post("/keys/:id/reset-devices",adminOnly,(req,res)=>{
  const rec=store.resetDevices(req.params.id);
  if(!rec) return res.status(404).json({error:"Không tìm thấy key."});
  store.audit("admin","key.reset-devices",rec.id);
  res.json({key: publicKey(rec)});
});
router.delete("/keys/:id",adminOnly,(req,res)=>{
  const del=store.deleteKey(req.params.id);
  if(!del) return res.status(404).json({error:"Không tìm thấy key."});
  store.audit("admin","key.delete",req.params.id);
  return res.json({ok:true});
});
router.get("/files",adminOnly,(req,res)=>{
  const db=store.getDb();
  res.json({files: db.files.map(f=>{ let plan=null; try{ const c=store.readFile(f.name); if(c!==null) plan=describeFilePlan(f.name,c);}catch{} return {...f, isDefault:f.name===db.settings.defaultFile, chunkCount:plan?plan.chunkCount:0, chunkMode:plan?plan.mode:"—", balanced:plan?plan.balanced:false, planWarnings:plan?plan.warnings.length:0}; }), defaultFile: db.settings.defaultFile});
});
router.post("/files/analyze",adminOnly,(req,res)=>{
  const {name,content}=req.body||{};
  let src= typeof content==="string"?content:null;
  if(src===null && typeof name==="string"&&name.trim()){ try{ src=store.readFile(name);}catch{ src=null; } }
  if(typeof src!=="string"||!src.trim()) return res.status(400).json({error:"Chưa có nội dung Lua để phân tích."});
  return res.json({name:name||"(chưa đặt tên)", plan: describeFilePlan(name||"payload", src)});
});
router.get("/files/:name",adminOnly,(req,res)=>{
  try{ const c=store.readFile(req.params.name); if(c===null) return res.status(404).json({error:"Không tìm thấy file."}); return res.json({name:req.params.name, content:c}); }catch(e){ return res.status(400).json({error:e.message}); }
});
router.post("/files",adminOnly,(req,res)=>{
  const {name,content}=req.body||{};
  if(typeof content!=="string"||!content.trim()) return res.status(400).json({error:"Nội dung Lua không được rỗng."});
  const bytes=Buffer.byteLength(content,"utf8");
  if(bytes>Number(process.env.MAX_FILE_BYTES||524288)) return res.status(413).json({error:"File vượt quá 512 KB."});
  try{
    const meta=store.saveFile(name,content);
    const plan=describeFilePlan(meta.name,content);
    store.audit("admin","file.upload",`${meta.name} ${meta.size}B chunks=${plan.chunkCount} mode=${plan.mode} balanced=${plan.balanced}`);
    return res.status(201).json({file:meta, plan});
  }catch(e){ return res.status(400).json({error:e.message}); }
});
router.delete("/files/:name",adminOnly,(req,res)=>{
  try{ const del=store.deleteFile(req.params.name); if(!del) return res.status(404).json({error:"Không tìm thấy file."}); store.audit("admin","file.delete",req.params.name); return res.json({ok:true}); }catch(e){ return res.status(400).json({error:e.message}); }
});
router.post("/files/:name/default",adminOnly,(req,res)=>{
  try{ const n=store.setDefaultFile(req.params.name); store.audit("admin","file.default",n); return res.json({defaultFile:n}); }catch(e){ return res.status(400).json({error:e.message}); }
});
router.get("/audit",adminOnly,(req,res)=> res.json({audit: store.getDb().audit.slice(0,100)}));
router.get("/revoked",adminOnly,(req,res)=> res.json({revoked: store.getDb().revokedLicenses||[]}));

module.exports={router, adminOnly};
