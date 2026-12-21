# HashLab v1.4.1 → v1.5: Kế hoạch nâng cấp API license/loader trên Render Free
## Chỉ phòng thủ — không bypass anti-cheat/executor/RemoteEvent/ToS

> **Phạm vi:** Chỉ bảo vệ API và mã bạn sở hữu. Không hướng dẫn né anti-cheat, phát hiện executor, ẩn tự động, bypass RemoteEvent hay vi phạm điều khoản Roblox.  
> **Bối cảnh đã xác minh:** Bootstrap v1.4.1 đã obfuscated + `load/loadstring`; obfuscation không giữ secret khi mã chạy trên client; payload `main` đang `HttpGet` nhánh `main` mutable từ GitHub; `/api/init` → `/api/stream` dùng HMAC với salt từng ở trong loader; một key đã lộ; request `unknown-device` từng được chấp nhận; Render Free ngủ sau 15 phút idle, cold start ~1 phút, filesystem ephemeral, 750 instance-hours/tháng, 0.1 CPU/512 MB, không scale, Postgres Free hết hạn 30 ngày, không backup [4](https://render.com/docs/free)[2](https://agentdeals.dev/vendor/render).  
> **Giả định chưa kiểm chứng:** Vì chưa có source backend, mọi khẳng định về TTL, replay, revoke, DB, rate limit hiện tại được ghi là **CÂU HỎI KIỂM TOÁN** cần xác minh trong code.  
> Ngôn ngữ: Tiếng Việt. Tài liệu nền: OWASP API Security Top 10 2023 [3](https://owasp.org/API-Security/editions/2023/en/0xa2-broken-authentication/)[5](https://safeguard.sh/resources/blog/owasp-api-security-top-10-explained) và Roblox HttpService [1](https://create.roblox.com/docs/reference/engine/classes/HttpService)[2](https://create.roblox.com/docs/cloud-services/http-service).

---

### 0. Mục tiêu

1. Bảo vệ quyền truy cập: chỉ license hợp lệ, chưa thu hồi, đúng scope file/version mới tạo được session và stream.
2. Chống request giả mạo/phát lại: mọi bước stream phải có nonce/sequence một lần, kiểm thứ tự, tiêu thụ atomic.
3. Giảm lộ secret: không nhúng HMAC secret/private key vào Lua; private key chỉ ở server; chữ ký không ngăn user sửa client/trích source.
4. Cải thiện kiểm toán: log đã redact, trace được key/session/nonce/file/version, revoke tức thì.
5. Vận hành được trên **Render Free dùng thử** mà không phụ thuộc RAM/filesystem local cho state bảo mật.

---

### 1. Kiến trúc đề xuất (tổng quan)

```
Client (game server)          API (Render Free)                     Store bền ngoài
     |  POST /api/init            |                                |
     |  {key, hwid?, file,        |  1. validate key, revoked?,    |  DB managed
     |   version}  ───────────►   |     scope, rate limit          |  (Postgres/ KV )
     |                            |  2. tạo session 128-bit        |  sessions, nonces
     |  ← {sessionId, ttl, quota}|  3. sinh queue nonce/seq        |  licenses, revokes
     |                            |                                |
     |  POST /api/stream (lặp)    |  4. check session live,        |
     |  {sessionId, seq, nonce} ─►|     seq==expected, nonce chưa |
     |  ← {chunk, sig, nextSeq}  |     dùng → mark used atomic   |
     |  ... cho tới done/expire   |  5. trả chunk + HMAC/chữ ký   |
     |  (expire/thu hồi → 401/403)|                                |
```

- **Session** là capability ngắn hạn, scope hẹp. **Chunk** là dữ liệu có chữ ký toàn vẹn.
- **Không lưu state bảo mật duy nhất trong RAM hay `/data` local** trên Render Free: mọi restart/idle sẽ mất [4](https://render.com/docs/free). Dùng store ngoài (xem §5).

---

### 2. Luồng init → session → stream → hết hạn/thu hồi

#### 2.1 Session
- **Sinh:** `crypto.randomBytes(16)` → 128-bit tối thiểu, hex/base64url. Không dùng `Math.random`, timestamp, counter.
- **TTL ngắn:** 120–300s từ lần cuối dùng (sliding) hoặc 600s tuyệt đối; hết TTL → xóa server, client phải init lại.
- **Scope:** `licenseId, file allowlist, version pin, quota`. Ví dụ: `session.file="main@abc1234"` chứ không phải `"main"` chung chung.
- **Quota:** `maxChunks, maxBytes, maxStreamsPerSession=1, maxSessionsPerLicensePerHour`.
- **Thu hồi:** `revoked_licenses, revoked_sessions` checked ở mọi `/stream`. Thu hồi license → tất cả session của nó chết ngay, không chờ TTL.

Pseudocode (server, khung chung, không exploit):
```js
// P0: tạo session
function createSession(license, reqFile, reqVersion){
  assert(license.active && !revoked(license.id));
  assert(allowlist.has(reqFile) && versionPinned(reqFile, reqVersion));
  assert(checkQuota(license.id));
  const sessionId = random128();
  const nonces = makeNonceQueue(totalChunks(reqFile, reqVersion)); // seq 1..N, mỗi nonce 128-bit
  store.saveSession({id:sessionId, licenseId:license.id, file:reqFile, version:reqVersion,
                     exp: now()+TTL, expectedSeq:1, nonces});
  audit({action:"session.create", licenseId:license.id, file:reqFile, version:reqVersion});
  return {sessionId, ttl:TTL};
}
```

#### 2.2 Stream
```
POST /api/stream {sessionId, seq, nonce, chunkHash?}
→ server: load session (từ DB)
→ if revoked|expired → 401/403
→ if seq != expectedSeq → 409 Conflict (sai thứ tự)
→ if nonce != expectedNonceFor(seq) hoặc đã dùng → 409 Replay
→ markUsed(nonce) atomic (DB transaction / compare-and-set)
→ expectedSeq++
→ trả {chunk, seq, sig, nextNonce?}
```

#### 2.3 Revoke/rotate (bắt buộc trước khi phát hành lại key đã lộ)
1. `revokeLicense(oldKeyId, reason="leaked")` → đưa vào denylist bền.
2. Tạo `newKey` mới, scope hẹp hơn nếu cần.
3. Client cũ init lại → 401 `license_revoked`.

---

### 3. Xác thực license vs toàn vẹn payload

| Mục | Đặt ở đâu | Mục đích |
|---|---|---|
| **License auth** | `Authorization: Bearer <license_token>` ngắn hạn hoặc `key` ở `/init` qua HTTPS-only | Xác định *ai* được tạo session |
| **Payload integrity** | HMAC server-side hoặc chữ ký bất đối xứng trên từng chunk | Chứng minh chunk không bị sửa trên đường truyền |

- **Tuyệt đối không nhúng HMAC secret hay private signing key vào Lua/client.** Salt từng ở trong loader đời trước không được coi là bí mật [giả định đã xác minh].
- Nếu dùng HMAC: secret chỉ ở server env var. Client không cần verify bằng secret đó; nếu muốn client verify, dùng **Ed25519/RSA**: private key chỉ ở server, public key có thể ở client nhưng **không ngăn user sửa client hoặc trích source đã gửi**.
- Chữ ký chỉ bảo vệ *tính toàn vẹn khi truyền*, không bảo vệ *bí mật source* — mọi byte gửi xuống client đều có thể bị lưu lại. Đây là giới hạn của obfuscation, không phải của Render hay Roblox.

> OWASP API2:2023 Broken Authentication khuyến nghị rate limit riêng cho auth, validate token đầy đủ, không dùng API key thay cho user auth khi không phù hợp [3](https://owasp.org/API-Security/editions/2023/en/0xa2-broken-authentication/).

---

### 4. Replay protection có trạng thái (server-stateful)

**Không chấp nhận HWID/`unknown-device`, User-Agent, IP làm bằng chứng mạnh** — đều giả mạo được (đã quan sát `unknown-device` được chấp nhận ⇒ phải coi là lỗi cần vá).

Thiết kế:
- **Queue nonce/sequence một lần:** server sinh `N` nonce ngẫu nhiên cho session (N = số chunk). Client phải gửi đúng `seq` và `nonce` của bước đó.
- **Kiểm thứ tự:** `seq` phải tăng 1 mỗi lần. Sai → 409.
- **Tiêu thụ atomic:** `UPDATE sessions SET nonce_used=true WHERE id=? AND seq=? AND used=false` trong transaction. Nếu 2 request đồng thời cùng nonce, chỉ 1 thành công; kẻ còn lại → 409.
- **Retry hợp lệ:** Cho phép retry cùng `seq+nonce` trong cửa sổ ngắn (30–60s) nếu server chưa mark used nhưng client thấy timeout. Sau khi mark used, retry cùng nonce → 409 kèm `nextExpectedSeq` để client tự đồng bộ, không tự sinh nonce mới.
- **Idempotency:** `Idempotency-Key` header cho `/init` (hash của `key+file+version+clientNonce`) để tránh double-create khi client retry.
- **Timeout:** Nếu client không gửi tiếp trong TTL, session expire → phải init mới.

---

### 5. Allowlist, giới hạn, validate, HTTPS-only, rate limit, log

#### 5.1 Allowlist file/version
- Chỉ phục vụ các `file` và `commit SHA` đã pin. Từ chối `file=../../`, `version=latest`.
- Payload `main` không `HttpGet` nhánh `main` mutable từ GitHub → pin vào commit hash bất biến, xác minh `sha256` trước khi serve. Đây là **Unsafe Consumption of APIs** (OWASP API10:2023) [5](https://safeguard.sh/resources/blog/owasp-api-security-top-10-explained): phải validate dữ liệu từ API ngoài.

#### 5.2 Giới hạn tài nguyên (OWASP API4:2023 Unrestricted Resource Consumption [5](https://prosopo.io/blog/owasp-api-security-top-10/))
- `Content-Type: application/json` + `Content-Length ≤ 4KB` cho `/init`, ≤ 1MB cho `/stream`.
- `maxChunkBytes=256KB`, `maxTotalBytesPerSession=5MB`, `maxChunksPerSession=50`.
- Trả `413` nếu vượt, `429` kèm `Retry-After` khi vượt quota.

#### 5.3 HTTPS-only + header
- Redirect/bounce mọi HTTP → HTTPS; set `Strict-Transport-Security`.
- Roblox HttpService chỉ gọi HTTPS tới domain ngoài, port 80/443 (trừ 1194 và <1024) [2](https://create.roblox.com/docs/cloud-services/http-service), không gửi được tới Roblox domain — nên API phải HTTPS công khai với chứng chỉ hợp lệ.

#### 5.4 Rate limit theo license/session/IP/route
- `/init`: 5 req/10 phút/license, 20 req/10 phút/IP, burst nhỏ.
- `/stream`: 60 req/phút/session, 120 req/phút/IP.
- Dùng sliding window / token bucket, lưu counter ở store bền, không phải RAM local.
- Tham chiếu OWASP API4 khuyến nghị limit đa cấp (per IP, per key, per user, per endpoint) và theo dõi tiêu thụ bất thường [1](https://www.veed.io/learn/api-security-best-practices).

#### 5.5 Log đã redact
- Log `licenseId hash, sessionId prefix, file, version, seq, result, latency`, **không log raw key, HMAC secret, full token**.
- Audit trail cho `revoke, rotate, allowlist change`.

---

### 6. Lưu trữ khi Render Free restart/idle/filesystem mất dữ liệu

Render Free docs: *filesystem ephemeral — mất mọi thay đổi local khi redeploy/restart/spin down; không gắn disk; có thể restart bất kỳ lúc nào; không dùng cho production* [4](https://render.com/docs/free). Postgres Free hết hạn 30 ngày, không backup; KV Free chỉ trong memory, restart là mất [1](https://socketjournal.com/render-free-tier-deploy/)[2](https://agentdeals.dev/vendor/render).

| Dùng để thử nghiệm Free | Yêu cầu production (không hứa với gói Free) |
|---|---|
| **Không lưu session/nonce/revoke duy nhất trong RAM hay `data/` local** | DB managed bền (Postgres/Redis managed ngoài Render hoặc paid disk). |
| Nếu vẫn thử trên Free: dùng **Postgres Free tạm** hoặc KV ngoài, chấp nhận **mất toàn bộ session khi idle/restart** và phải init lại. Ghi rõ trong docs. | TTL ngắn + revoke phải đồng bộ tức thì qua DB chính; backup, retention, encrypt at rest. |
| Không hứa uptime/persistence mà Free không có. **Không đề xuất keep-alive ping để né sleep** (trái mục đích thử nghiệm). | Theo tài liệu, vượt 750h/tháng hoặc hết hạn DB → suspend/xóa [4](https://render.com/docs/free)[3](https://ethiodeploy.com/blog/hosting/render-free-tier-cold-starts). |

> **Trade-off:** Free giúp thử luồng miễn phí nhưng mọi kiểm soát chống replay/revoke sẽ mất khi service ngủ nếu dựa vào local. Vì vậy phải thiết kế để **chạy được cả khi cold start ~1 phút** [4](https://render.com/articles/do-render-apps-sleep-or-have-cold-starts): client phải xử lý retry và init lại, server phải hydrat state từ store bền.

---

### 7. Threat model ngắn (giả định client bị kiểm soát)

- **Key/token có thể bị sao chép:** một key đã lộ → kẻ khác có thể gọi `/init` như hợp lệ. Giảm thiểu bằng revoke/rotate scope hẹp + TTL ngắn + quota, không bằng HWID.
- **HWID/User-Agent/IP giả mạo:** `unknown-device` từng được chấp nhận ⇒ coi HWID là tín hiệu yếu, chỉ dùng để giới hạn mềm, không để cấp quyền.
- **Source đã gửi có thể bị lưu:** mọi byte trong chunk đã verify đều có thể bị trích, lưu, chia sẻ lại. Obfuscation chỉ tăng chi phí đọc, **không giữ bí mật lâu dài** — không đặt secret lâu hạn trong payload.
- **Giới hạn obfuscation:** packed/obfuscated `load/loadstring` vẫn phải giải mã trong RAM client trước khi chạy → attacker kiểm soát máy có thể dump. Đừng dựa vào nó cho quyết định cấp quyền; quyết định ở server với session/scope/revoke.

---

### 8. Checklist kiểm thử (expected result)

| Case | Request | Expected |
|---|---|---|
| **Key sai** | `POST /init {key:"sai"}` | `401 license_invalid` |
| **Key thu hồi** | key đã `revoke` | `401 license_revoked` (cả session cũ → 401/403) |
| **Session hết hạn** | `/stream` sau TTL 300s idle | `401 session_expired`, phải init lại |
| **Replay nonce** | gửi lại cùng `nonce` đã dùng | `409 replay_detected` |
| **Sai sequence** | gửi `seq=5` khi expect `3` | `409 wrong_sequence {expected:3}` |
| **Scope sai file/version** | `file="admin"` hoặc `version` không pin | `403 scope_denied` |
| **Duplicate/concurrent stream** | 2 request cùng `seq+nonce` đồng thời | 1 → `200`, 1 → `409` (atomic) |
| **Burst rate limit** | 20 `/init` /phút từ 1 IP | `429 Too Many Requests` + `Retry-After` |
| **Payload quá lớn** | file > `maxTotalBytes` | `413 payload_too_large` |
| **HTTP downgrade** | gọi `http://` thay vì `https://` | `301/403` HTTPS-only |
| **Restart/cold start** | restart service Render (mất RAM/FS) | session cũ → `401` (do store bền), init mới → `200` sau ~1 phút cold start [4](https://render.com/articles/do-render-apps-sleep-or-have-cold-starts) |
| **Dependency hash sai** | GitHub file `main` đổi commit không pin, sha256 lệch | `502 upstream_integrity_failed`, không serve |

*Ghi chú kiểm thử:* Mỗi case cần 2 lần chạy: lần 1 sau restart, lần 2 ngay sau để chắc không phụ thuộc local.

---

### 9. Xếp hạng P0/P1/P2

**P0 — chặn truy cập lậu & replay (làm trước khi phát hành lại):**
- Thu hồi/rotate key đã lộ; scope theo file/version pin.
- Session 128-bit ngẫu nhiên, TTL ngắn, store bền ngoài.
- Nonce/sequence một lần + tiêu thụ atomic + kiểm thứ tự.
- Rate limit `/init` và `/stream` đa cấp + giới hạn size.

**P1 — giảm lộ secret & tăng kiểm toán:**
- Không nhúng secret vào Lua; nếu cần verify client, dùng chữ ký bất đối xứng (private chỉ server) và ghi rõ giới hạn.
- Pin dependency GitHub vào commit hash, verify sha256; từ chối nếu lệch.
- Log redact + audit revoke/allowlist.

**P2 — cứng hóa vận hành:**
- HTTPS-only, HSTS, validate schema, `Retry-After`, idempotency key.
- Tách rõ docs `Free = thử nghiệm` vs `Production = DB bền + không ngủ + backup`; không hứa uptime Free.
- Chaos test restart/cold start đúng như checklist.

---

### 10. Cấu hình Render Free phù hợp thử nghiệm

- **Service:** Starter Free 0.1 CPU/512 MB, 750 instance-hours/workspace/tháng [2](https://agentdeals.dev/vendor/render)[4](https://render.com/docs/free). Một service chạy liên tục ~720–744h/tháng sẽ gần hết hạn; 2 service sẽ vượt.
- **Sleep:** Tự spin down sau 15 phút không có inbound HTTP/WebSocket; wake ~1 phút, hiện loading page [4](https://render.com/articles/do-render-apps-sleep-or-have-cold-starts).
- **Filesystem:** Ephemeral, mất khi redeploy/restart/spin down; không gắn disk trên Free [4](https://render.com/docs/free).
- **DB:** Postgres Free 1 GB/256 MB/100 connections, hết hạn 30 ngày + 14 ngày grace rồi xóa, không backup [1](https://socketjournal.com/render-free-tier-deploy/); KV Free 25 MB, chỉ memory [2](https://agentdeals.dev/vendor/render).
- **Không scale, không SSH, không job nền, không private traffic** trên Free; không gửi SMTP port 25/465/587 [4](https://render.com/docs/free).
- **Khuyên:** Dùng Free chỉ để chạy thử checklist, chấp nhận mất session khi ngủ, test retry/cold start. Không dùng cho bản cho người dùng thực.

---

### 11. Danh sách câu hỏi cần kiểm tra trong source backend (đánh dấu giả định)

1. TTL session hiện bao lâu? Có sliding không? Lưu ở RAM, filesystem local hay DB ngoài?
2. Nonce/sequence có tồn tại không? Có check thứ tự và mark used atomic không? Retry được xử lý thế nào?
3. Revoke license/session được kiểm ở cả `/init` và `/stream` chưa? Có lan tức thì không?
4. Allowlist file/version được enforce ở đâu? Có pin commit hash và verify sha256 cho `main` không?
5. Rate limit áp theo license/session/IP/route hay chỉ IP? Có `Retry-After` không?
6. Giới hạn `Content-Length/chunkBytes/totalBytes` đã có chưa? Trả mã nào khi vượt?
7. HMAC/Chữ ký dùng secret nào? Secret có từng ở trong loader không? Private key có chỉ ở server không?
8. Log có chứa raw key/token không? Đã redact chưa?
9. Store nào đang dùng? Có mất khi Render restart/idle không? Postgres Free đã quá 30 ngày chưa?
10. HTTPS-only và HSTS đã bật chưa? Có chấp nhận `unknown-device` hay HWID rỗng không?

---

### 12. Tài liệu tham khảo

- Render: *Deploy for Free* — Free web service 0.1 CPU/512 MB, 750h/tháng, ngủ 15 phút, cold start ~1 phút, filesystem ephemeral, không disk, Postgres Free hết hạn 30 ngày, không backup, KV Free không persist [4](https://render.com/docs/free)[1](https://socketjournal.com/render-free-tier-deploy/)[2](https://agentdeals.dev/vendor/render)[4](https://render.com/articles/do-render-apps-sleep-or-have-cold-starts).
- OWASP API Security Top 10 2023: API2 Broken Authentication, API4 Unrestricted Resource Consumption, API10 Unsafe Consumption [3](https://owasp.org/API-Security/editions/2023/en/0xa2-broken-authentication/)[5](https://safeguard.sh/resources/blog/owasp-api-security-top-10-explained).
- Roblox HttpService: `RequestAsync/GetAsync/PostAsync`, cần bật HTTP Requests, limit 500 req/phút, User-Agent/Roblox-Id bị khóa, chỉ HTTPS/port hợp lệ [1](https://create.roblox.com/docs/reference/engine/classes/HttpService)[2](https://create.roblox.com/docs/cloud-services/http-service).

*Mọi mục ghi **giả định chưa kiểm chứng** cần được xác minh trực tiếp trong source backend trước khi coi là đã có.*
