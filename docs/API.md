# API Reference

Base URL: `https://your-service.onrender.com`

Loader dùng giao thức `text/plain` dạng `key=value`, không cần JSON library.
Admin API dùng JSON + Bearer token.

## Công khai

### `GET /health`

```json
{ "ok": true, "service": "hashlab-anticrack", "version": "1.1.1",
  "uptimeSeconds": 120, "sessions": 1, "defaultFile": "example",
  "setup": "env", "adminConfigured": true,
  "loaderGuard": "on", "loaderObfuscated": true }
```

`loaderGuard`: `on` | `strict` | `off` (BROWSER_GUARD).
`loaderObfuscated`: true khi `OBFUSCATE_LOADER` khác `0`.

`setup` là `env` (đủ secret trong biến môi trường), `auto-fallback` (đã tự sinh
và lưu `data/secrets.json`) hoặc `auto-fallback` + cảnh báo trong log khi không
ghi được file. Health không tiết lộ giá trị secret hay admin key.

### `GET /livekeep`

```text
ok=1
server=hashlab
version=1.0.0
time=1770000000000
```

### `GET /loader/bootstrap` (hoặc `/loader/bootstrap.lua`)

Trả Lua đã ghép: `sha256.lua` + `protected_env.lua` + `bootstrap.lua`; cấu hình
`__API_BASE__`, `__ENTRY_FILE__`, `__CLIENT_SALT__` được thay server-side, sau đó
**làm rối** (xoá toàn bộ comment, chỉ giữ một header `--[[ ]]`, hex + chia mảnh +
xáo thứ tự + wrapper giải mã) khi `OBFUSCATE_LOADER` khác `0`.

Không cache (`Cache-Control: no-store`). Output được cache trong process theo nội
dung; restart server sinh obfuscation mới.

**Browser guard** (`lib/browser-guard.js`), áp dụng cho toàn bộ `/loader/*`:

| Request | Kết quả |
|---|---|
| UA trình duyệt + `Sec-Fetch-Dest: document/iframe/embed/object` | HTML rác (200, `noindex`) |
| UA trình duyệt + `Sec-Fetch-Mode: navigate` | HTML rác |
| UA trình duyệt + `Accept: text/html` (và `BROWSER_GUARD=on`) | HTML rác |
| `BROWSER_GUARD=strict` + mọi UA trình duyệt | HTML rác (kể cả `fetch()` trong devtools) |
| `Roblox/WinInet`, Synapse, curl, http_request, UA trong `CLIENT_UA_ALLOWLIST` | Lua (đã làm rối) |
| `BROWSER_GUARD=off` | Luôn trả Lua |

Trang rác được sinh ngẫu nhiên mỗi request, không chứa code loader/salt/tên file thật.
Nó chỉ là lớp làm khó; UA và header có thể bị giả.

`GET /robots.txt` → `User-agent: *&#10;Disallow: /`.

### `GET /loader/:file`

Các file cho phép: `loader.lua`, `sha256.lua`, `protected_env.lua`, `bootstrap.lua`.

### `POST /api/init`

Body (`text/plain`):

```
key=<urlencoded>&hwid=<urlencoded-device-id>&file=<optional>
```

Thành công (200):

```
ok=1
session=<hex32>
sha=<64 hex>
file=example
steps=7
chunking=markers
interval=40
expires=120000
```

`chunking` cho biết cách chia payload:

- `markers`: chia theo comment `--@@CHUNK <pct>`; section thiếu cân bằng được gộp.
- `auto`: không có marker; tách tại ranh giới khối Lua cấp cao nhất (chỉ khi
  payload không có `local` cấp cao nhất).
- `single`: gửi trọn 1 chunk — payload có `local` cấp cao nhất, hoặc chỉ có một
  khối lớn/không có ranh giới an toàn. `steps=1`, `percent=100`.

Lỗi: status 4xx + body `ok=0\nerror=...`. Các lý do thường gặp:
`Key không tồn tại...`, `Key đã bị khoá (ban)...`, `Key đã hết hạn.`,
`Key đã đạt giới hạn số thiết bị.`, `Payload rỗng hoặc chỉ chứa chú thích.`

Lưu ý: `key` được băm SHA-256 + pepper để so khớp; HWID được băm trước khi
lưu. Giới hạn thiết bị áp dụng tại đây.

### `POST /api/stream`

Body:

```
session=<id>&sha=<rolling sha>
```
(Bản 1.2.0 đã xoá yêu cầu gửi `key` trong mỗi request tải chunk. Session ID là token ngắn hạn đã được xác thực).

Thành công (200):

```
ok=1
percent=14
sig=<hmac-sha256 hex>
next=<rolling sha mới hoặc "-">
done=0
file=example
step=2
total=7
@@CHUNK@@
<Lua source của chunk>
```

- `sig = HMAC_SHA256(CLIENT_VERIFY_SALT, chunk + "|" + percent + "|" + session + "|" + sha)`
- Mỗi lần gọi hợp lệ, SHA cũ bị huỷ. Replay → 403.
- Phiên hết hạn sau `SESSION_TTL_MS`; chunk cuối xoá phiên.

Có thể gửi JSON thay vì text (`Content-Type: application/json`) và đặt
`Accept: application/json` để nhận JSON. Loader Lua dùng text.

## Admin

Tất cả route dưới `/admin/api`. Trừ `/login`, phải có:

```
Authorization: Bearer <token>
```

### `POST /admin/api/login`

```json
{ "adminKey": "admin-key-tho" }
→ { "token": "..." }
```

Server băm SHA-256, so constant-time với `ADMIN_KEY_SHA256`. Token ký HMAC,
hết hạn theo `ADMIN_TOKEN_TTL_MIN`.

### `GET /admin/api/stats`

```json
{ "stats": { "keys": { "total": 2, "active": 1, "banned": 1, "expired": 0 },
             "files": 1, "defaultFile": "example", "auditEntries": 8 },
  "files": [...] }
```

### Keys

| Method | Path | Body | Việc |
|---|---|---|---|
| GET | `/keys` | – | danh sách (hash + hint, không có key thô) |
| POST | `/keys` | `{label, key?, maxDevices, days}` | tạo key; trả `plaintext` đúng 1 lần |
| PATCH | `/keys/:id` | `{banned: true/false}` | ban / mở khoá |
| POST | `/keys/:id/reset-devices` | – | xoá toàn bộ HWID đã gắn |
| DELETE | `/keys/:id` | – | xoá key |

### Files

| Method | Path | Body | Việc |
|---|---|---|---|
| GET | `/files` | – | danh sách + cờ mặc định + `chunkCount`, `chunkMode`, `balanced`, `planWarnings` |
| GET | `/files/:name` | – | nội dung Lua |
| POST | `/files/analyze` | `{name?, content?}` | phân tích chia chunk, không lưu |
| POST | `/files` | `{name, content}` | tạo mới / ghi đè (≤ 512 KB); trả kèm `plan` |
| POST | `/files/:name/default` | – | đặt payload mặc định |
| DELETE | `/files/:name` | – | xoá (không xoá `example`) |

`plan` / kết quả `/files/analyze`:

```json
{ "mode": "markers|auto|single", "balanced": true, "chunkCount": 7,
  "warnings": ["..."], "chunks": [{ "index": 1, "percent": 6, "lines": 12, "chars": 310,
  "preview": "..." }] }
```

### `GET /admin/api/audit`

100 sự kiện gần nhất: login, tạo/ban/xoá key, upload/xoá file, init/stream bị
từ chối.

## Chính sách

- init: 30 yêu cầu/phút/IP
- stream: 120 yêu cầu/phút/IP
- loader: 60 yêu cầu/phút/IP
- admin login: 8 yêu cầu/5 phút/IP

Giới hạn mặc định theo IP; có thể chỉnh trong `server.js`.


## Loader hardening (v1.1.1)

- **Chunk an toàn**: server tokenize Lua/Luau để tìm ranh giới khối cấp cao nhất;
  không cắt giữa `function`/`if`/`for`/`while`/`do`/`repeat`. Payload có `local`
  cấp cao nhất được gửi trọn một chunk. Marker `--@@CHUNK` chỉ được nhận khi là
  comment thật bắt đầu dòng.
- **Obfuscation**: `OBFUSCATE_LOADER=1` (mặc định). Không phải mã hoá.
- **Browser guard**: `BROWSER_GUARD=on` (mặc định), `strict`, `off`.
  `CLIENT_UA_ALLOWLIST` thêm UA client. Không phải ranh giới bảo mật.
- **HTTPS**: bootstrap tự đổi `http://` → `https://` cho host không phải localhost;
  nên dùng https trong local script để bảo vệ cả bước tải bootstrap.
