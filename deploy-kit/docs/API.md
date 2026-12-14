# API Reference

Base URL: `https://your-service.onrender.com`

Loader dùng giao thức `text/plain` dạng `key=value`, không cần JSON library.
Admin API dùng JSON + Bearer token.

## Công khai

### `GET /health`

```json
{ "ok": true, "service": "hashlab-anticrack", "version": "1.0.0",
  "uptimeSeconds": 120, "sessions": 1, "defaultFile": "example" }
```

### `GET /livekeep`

```text
ok=1
server=hashlab
version=1.0.0
time=1770000000000
```

### `GET /loader/bootstrap` (hoặc `/loader/bootstrap.lua`)

Trả Lua đã ghép: `sha256.lua` + `protected_env.lua` + `bootstrap.lua`, cấu hình
`__API_BASE__`, `__ENTRY_FILE__`, `__CLIENT_SALT__` được thay server-side.
Không cache (`Cache-Control: no-store`) để đổi salt/default file có hiệu lực ngay.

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
interval=40
expires=120000
```

Lỗi: status 4xx + body `ok=0\nerror=...`.

Lưu ý: `key` được băm SHA-256 + pepper để so khớp; HWID được băm trước khi
lưu. Giới hạn thiết bị áp dụng tại đây.

### `POST /api/stream`

Body:

```
key=<urlencoded>&session=<id>&sha=<rolling sha>
```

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
| GET | `/files` | – | danh sách + cờ mặc định |
| GET | `/files/:name` | – | nội dung Lua |
| POST | `/files` | `{name, content}` | tạo mới / ghi đè (≤ 512 KB mặc định) |
| POST | `/files/:name/default` | – | đặt payload mặc định |
| DELETE | `/files/:name` | – | xoá (không xoá `example`) |

### `GET /admin/api/audit`

100 sự kiện gần nhất: login, tạo/ban/xoá key, upload/xoá file, init/stream bị
từ chối.

## Chính sách

- init: 30 yêu cầu/phút/IP
- stream: 120 yêu cầu/phút/IP
- loader: 60 yêu cầu/phút/IP
- admin login: 8 yêu cầu/5 phút/IP

Giới hạn mặc định theo IP; có thể chỉnh trong `server.js`.
