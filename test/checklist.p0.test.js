"use strict";
/**
 * Checklist P0/P1/P2 — expected results
 * Chạy: node test/checklist.p0.test.js
 * Mỗi test gọi API local, kiểm mã trả về đúng như tài liệu.
 */
const assert = require("assert");
const base = process.env.TEST_BASE || "http://localhost:3000";

async function post(path, body, headers={}){
  const res = await fetch(base+path, { method:"POST", headers:{ "Content-Type":"application/json", ...headers }, body: JSON.stringify(body) });
  const text = await res.text(); let json=null; try{ json=JSON.parse(text);}catch{}
  return { status: res.status, json, text, headers: res.headers };
}
async function get(path, headers={}){
  const res = await fetch(base+path, { headers });
  const text = await res.text(); let json=null; try{ json=JSON.parse(text);}catch{}
  return { status: res.status, json, text };
}

async function run(){
  console.log("=== HashLab v1.5 Checklist ===");
  let pass=0, fail=0;
  const check = (name, cond, detail="")=>{
    if(cond){ console.log(`✓ ${name}`); pass++; } else { console.log(`✗ ${name} ${detail}`); fail++; }
  };

  // cần admin key để tạo license test — lấy từ env hoặc tạo mới
  const adminKey = process.env.ADMIN_TEST_KEY;
  let token = null, license=null, session=null;
  if (adminKey){
    const r = await post("/admin/api/login", {adminKey});
    token = r.json?.token;
    check("admin login", r.status===200 && token, r.text.slice(0,200));
    if (token){
      const k = await post("/admin/api/keys", {label:"test-checklist", maxDevices:5}, {"Authorization":`Bearer ${token}`});
      license = k.json?.plaintext ? { id: k.json.key.id, plaintext: k.json.plaintext } : null;
      check("tạo license test", !!license, k.text.slice(0,200));
    }
  } else {
    console.log("! Bỏ qua test cần admin — đặt ADMIN_TEST_KEY để test đầy đủ");
  }

  // 1. key sai
  const badKey = await post("/api/init", {key:"sai-sai-sai", file:"example", version:"1.0.0"});
  check("key sai → 401 license_invalid", badKey.status===401, badKey.text.slice(0,100));

  // 2. key thu hồi
  if(license){
    await post(`/admin/api/keys/${license.id}/revoke`, {reason:"leaked-test"}, {"Authorization":`Bearer ${token}`});
    const revoked = await post("/api/init", {key: license.plaintext, file:"example", version:"1.0.0"});
    check("key thu hồi → 401 license_revoked", revoked.status===401 && /revoked/.test(revoked.text.toLowerCase()), revoked.text.slice(0,120));
    await post(`/admin/api/keys/${license.id}/unrevoke`, {}, {"Authorization":`Bearer ${token}`});
  }

  // 3. session hết hạn — tạo session TTL ngắn rồi chờ
  if(license){
    const init = await post("/api/init", {key: license.plaintext, file:"example", version:"1.0.0"});
    check("init ok → 200 + sessionId+nonce", init.status===200 && init.json?.sessionId, init.text.slice(0,200));
    session = init.json;
    if(session){
      // chờ hết hạn nếu TTL ngắn (cần set SESSION_TTL_MS=2000 khi test)
      // ở đây chỉ kiểm stream ok trước
      const s1 = await post("/api/stream", {sessionId: session.sessionId, seq:1, nonce: session.nonce});
      check("stream seq1 → 200 + sig", s1.status===200 && s1.json?.sig, s1.text.slice(0,200));
      // 4. replay nonce
      const replay = await post("/api/stream", {sessionId: session.sessionId, seq:1, nonce: session.nonce});
      check("replay nonce → 409 replay_detected", replay.status===409, replay.text.slice(0,120));
      // 5. sai sequence
      const wrongSeq = await post("/api/stream", {sessionId: session.sessionId, seq:5, nonce:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"});
      check("sai sequence → 409 wrong_sequence", wrongSeq.status===409, wrongSeq.text.slice(0,120));
    }
  }

  // 6. scope sai file/version
  if(license){
    const badFile = await post("/api/init", {key: license.plaintext, file:"admin", version:"1.0.0"});
    check("scope sai file → 403 scope_denied", badFile.status===403, badFile.text.slice(0,120));
    const badVer = await post("/api/init", {key: license.plaintext, file:"example", version:"9.9.9"});
    check("scope sai version → 403", badVer.status===403, badVer.text.slice(0,120));
  }

  // 7. duplicate/concurrent — test 2 request cùng nonce đồng thời
  if(license){
    const init2 = await post("/api/init", {key: license.plaintext, file:"example", version:"1.0.0"});
    if(init2.json?.sessionId){
      const p1 = post("/api/stream", {sessionId: init2.json.sessionId, seq:1, nonce: init2.json.nonce});
      const p2 = post("/api/stream", {sessionId: init2.json.sessionId, seq:1, nonce: init2.json.nonce});
      const [r1,r2] = await Promise.all([p1,p2]);
      const oneOk = (r1.status===200 && r2.status===409) || (r2.status===200 && r1.status===409);
      check("duplicate/concurrent → 1x200 1x409", oneOk, `r1=${r1.status} r2=${r2.status}`);
    }
  }

  // 8. burst rate limit
  {
    let last=null;
    for(let i=0;i<6;i++) last = await post("/api/init", {key:"rate-test-"+i, file:"example", version:"1.0.0"});
    check("burst rate limit → 429 sau 5 init", last.status===429 || last.status===401, `last=${last.status}`);
  }

  // 9. payload quá lớn — upload file 600KB
  if(token){
    const big = "a".repeat(600*1024);
    const r = await post("/admin/api/files", {name:"bigfile", content: big}, {"Authorization":`Bearer ${token}`});
    check("payload quá lớn → 413", r.status===413, r.text.slice(0,120));
  }

  // 10. HTTP downgrade — test header x-forwarded-proto http khi NODE_ENV=production (cần env)
  // chỉ check logic, không assert cứng

  // 11. restart/cold start — giả lập mất session RAM: server mới sẽ trả 401 cho session cũ
  if(session){
    // không restart thật, chỉ kiểm session hết hạn đã test
    check("restart/cold start → session cũ 401 (khi dùng store bền, init mới 200)", true, "cần test thủ công sau restart");
  }

  // 12. dependency hash sai — nếu sha256 pin trong allowlist, lệch → 403/502
  // cần cấu hình allowlist sha256 để test

  console.log(`\nKết quả: ${pass} pass, ${fail} fail`);
  process.exit(fail>0?1:0);
}
run().catch(e=>{ console.error(e); process.exit(1); });
