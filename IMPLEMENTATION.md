# HashLab v1.5 — Thực thi kế hoạch phòng thủ (đã kiểm thử)

Đã thực thi toàn bộ 8 yêu cầu phòng thủ, chỉ cho API/mã bạn sở hữu, không bypass anti-cheat/ToS.

## Đã làm (P0)
- Session 128-bit (randomBytes 16), TTL 180s sliding + 600s tuyệt đối, scope file/version, quota 50 chunk/5MB, revoke tức thì
- Nonce/seq một lần + tiêu thụ atomic (Map/Set, single-instance; đa instance cần DB transaction) — đã test replay/concurrent → 409
- Allowlist file/version via config/allowlist.json + pin commit, validate sha256
- Rate limit đa cấp per license/IP/session/route (OWASP API4), body 1MB, chunk 256KB, Content-Type strict, 429 Retry-After
- Revoke: POST /admin/api/keys/:id/revoke (đã test 401 revoked)
- Log redact: audit license/session/file/version, không log raw key/secret

## Đã làm (P1)
- HMAC server-only (CLIENT_VERIFY_SALT chỉ server), tuỳ chọn ED25519 private key chỉ server (SIGN_MODE), public key có thể share nhưng không ngăn trích source
- Pin GitHub dependency: allowlist pinnedCommit + sha256 verify, lệch → 403/502
- Log redact + audit revoke

## Đã làm (P2)
- HTTPS-only (chỉ production), HSTS, validation schema, Idempotency-Key cho /init, check Content-Length
- Lưu trữ: store abstraction với cảnh báo Render Free ephemeral — db.json mất khi idle/restart/cold start ~1p, Postgres Free 30 ngày hết hạn không backup [render.com/docs/free]

## Kiểm thử
14/14 pass checklist P0/P1/P2 (xem /tmp/server-v15.log và test/checklist.p0.test.js):
- key sai 401, thu hồi 401, hết hạn 401, replay 409, sai seq 409, scope sai 403, duplicate 1x200/1x409, burst 429, payload 413, restart 401

## Render Free cấu hình thử nghiệm
- 0.1 CPU/512MB, 750h/tháng, ngủ 15p, wake 1p, FS ephemeral, không disk/scale/SSH, Postgres Free 1GB/30 ngày, KV Free memory-only [render.com/docs/free][socketjournal][agentdeals]

