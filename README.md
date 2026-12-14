# HashLab Anti-Crack — Render API + Lua Loader

Bộ kit thật, chạy được độc lập:

- **Render API** (Node.js 20 + Express 4) giữ payload, key và quyết định cấp quyền.
- **Rolling SHA-256**: mỗi chặng cần SHA của chặng trước; SHA cũ bị huỷ ngay.
- **HMAC-SHA256** trên từng chunk; client kiểm tra trước khi chạy.
- **Admin panel** `/admin`: thêm/ban/xoá key, reset thiết bị, upload/xoá/đặt payload mặc định, audit log.
- **Admin key chỉ lưu SHA-256** trong `ADMIN_KEY_SHA256`; user key lưu dạng SHA-256 + pepper.
- **Self-ping mỗi 5 phút** trong process + script/GitHub Action ping bên ngoài.
- **Loader Lua** phía người dùng chỉ cần dán key và load `/loader/bootstrap`.

> Đây là lớp **tăng chi phí tấn công**, không phải bảo vệ tuyệt đối. Người kiểm soát máy
> client vẫn có thể hook `loadstring`, đọc key hoặc bỏ qua kiểm tra chữ ký. Mọi quyết định
> cấp quyền thật phải nằm trên server. Xem phần **Giới hạn** bên dưới.

---

## 1. Cấu trúc

```
.
├── server.js                 # Express app, API, self-ping
├── lib/
│   ├── admin.js              # Admin API + auth
│   ├── loader.js             # init / stream / rolling SHA / chunking
│   ├── security.js           # hash, HMAC, token, env validation
│   └── store.js              # JSON store, key/file/audit
├── admin/index.html          # Admin panel một trang
├── client/
│   ├── loader.lua            # LOCAL SCRIPT phát cho người dùng
│   ├── bootstrap.lua         # phần thân được ghép server-side
│   ├── protected_env.lua     # môi trường cô lập
│   └── sha256.lua            # SHA-256 + HMAC thuần Lua
├── payloads/example.lua      # payload mẫu 7 chặng
├── tools/
│   ├── hash-key.js           # SHA-256 của một key
│   └── new-admin.js          # sinh admin key mới
├── scripts/keepalive.sh      # ping ngoài mỗi 5 phút
├── .github/workflows/keepalive.yml
├── render.yaml
└── .env.example
```

---

## 2. Chạy local

```bash
npm install
cp .env.example .env

# Sinh bí mật
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # LÀM 4 LẦN
node tools/new-admin.js                                                    # admin key + hash

# Điền .env:
# KEY_PEPPER, HWID_PEPPER, CLIENT_VERIFY_SALT, ADMIN_SESSION_SECRET
# ADMIN_KEY_SHA256 (lấy từ tools/new-admin.js)
# PUBLIC_URL=http://localhost:3000
# SEED_DEMO_KEY=1  ← chỉ để test nhanh

npm start
```

Mở:

- Admin panel: <http://localhost:3000/admin>
- Health: <http://localhost:3000/health>
- Bootstrap: <http://localhost:3000/loader/bootstrap> (hoặc `/loader/bootstrap.lua`)

Nếu bật `SEED_DEMO_KEY=1`, console sẽ in một key demo. **Tắt biến này và xoá key demo
trước khi lên production.**

---

## 3. Deploy Render

### Cách A — Git + Blueprint

1. Push thư mục này lên một repo **Private** (không commit `.env`).
2. Render → **New +** → **Blueprint** → chọn repo (đã có `render.yaml`).
3. Mở service → **Environment**, điền:

| Biến | Cách lấy |
|---|---|
| `PUBLIC_URL` | `https://ten-service.onrender.com` (nếu bỏ trống, server tự dùng `RENDER_EXTERNAL_URL`) |
| `ADMIN_KEY_SHA256` | `node tools/new-admin.js` |
| `KEY_PEPPER` | `openssl rand -hex 32` |
| `HWID_PEPPER` | `openssl rand -hex 32` |
| `CLIENT_VERIFY_SALT` | `openssl rand -hex 32` |
| `ADMIN_SESSION_SECRET` | `openssl rand -hex 32` |

4. Deploy lại. Kiểm tra `PUBLIC_URL/health` trả `{"ok":true,...}`.
5. Vào `/admin`, đăng nhập bằng **admin key thô** (không phải hash), tạo key người dùng.
6. Sửa `API_URL` trong `client/loader.lua` thành domain Render.

Ở `NODE_ENV=production`, server **từ chối khởi động** nếu còn secret mẫu
(`thay-bang…`) hoặc `ADMIN_KEY_SHA256` không phải 64 ký tự hex. Đây là cố ý:
tránh deploy nhầm cấu hình mẫu lên Internet.

### Cách B — Web Service thủ công

- Build: `npm install`
- Start: `npm start`
- Health check path: `/health`
- Runtime: Node 20+
- **Không** đặt admin key thô trong mã, repo hay biến `NEXT_PUBLIC_*`.

---

## 4. Local script cho người dùng

Người dùng chỉ dán key vào giữa `[[` và `]]`:

```lua
getgenv().HashLabKey = ([[ nhap-key-o-day ]]):gsub("%s+", "")
loadstring(game:HttpGet("https://your-service.onrender.com/loader/bootstrap"))()
```

Với executor không có `game:HttpGet`, dùng file `client/loader.lua` (đã hỗ trợ
`http_request`, `syn.request`, `request`, Roblox `HttpService`).

Luồng thực tế:

1. Loader tải **bootstrap** từ `/loader/bootstrap`.
2. Bootstrap có SHA-256/HMAC + protected env + cấu hình API được server ghép vào.
3. Gọi `/api/init` bằng key + HWID → nhận `session` + `sha` đầu tiên + tên payload.
4. Gọi `/api/stream` lần lượt; kiểm tra HMAC, chạy chunk, xoá biến chứa chunk.
5. Mỗi phản hồi chứa `next` SHA mới; server huỷ SHA cũ → không replay được.
6. Hoàn tất chunk 100% (hoặc `done=1`), phiên bị xoá.

### Payload và marker

Payload nên là các khối Lua **hoàn chỉnh**:

```lua
--@@CHUNK 6
if not _M.state then _M.state = {} end
print("init")

--@@CHUNK 28
function _M.state.hello() print("hello") end

--@@CHUNK 100
_M.state.hello()
```

Server đọc marker và chỉ trả đúng chunk ở mỗi bước. Nếu file không có marker,
server chia đều theo dòng (có nguy cơ cắt giữa khối lệnh — chỉ dùng cho file test).

Biến có sẵn trong payload:

- `_M` — bảng trạng thái ẩn dùng chung giữa các chunk.
- `HL.key`, `HL.hwid`, `HL.session`, `HL.file`, `HL.api`, `HL.hash(str)`.
- Thư viện standard + một allowlist Roblox API (xem `client/protected_env.lua`).

---

## 5. Admin

Đường dẫn: `PUBLIC_URL/admin`. Admin key **thô** chỉ nhập ở form đăng nhập và gửi
qua HTTPS; server băm SHA-256 rồi so sánh constant-time với `ADMIN_KEY_SHA256`.
Sau đăng nhập, server cấp Bearer token ký HMAC, hết hạn theo `ADMIN_TOKEN_TTL_MIN`.

| Việc cần làm | Cách |
|---|---|
| Thêm key | Form “Tạo key mới”; key thô hiện một lần |
| Ban / mở khoá | Nút **Ban** / **Mở khoá** trong bảng |
| Xoá key | Nút **Xoá** |
| Reset thiết bị | Nút **Reset** (xoá danh sách HWID đã đăng ký) |
| Upload / sửa payload | Tab **Payload files** → dán nội dung hoặc chọn file `.lua` |
| Đặt payload mặc định | Nút **Mặc định** |
| Xoá payload | Nút **Xoá** (không cho xoá `example`) |
| Theo dõi | Tab **Audit log** (100 sự kiện gần nhất) |

API admin dùng `Authorization: Bearer <token>`. Chi tiết tại `docs/API.md`.

### Bảo vệ admin

- Chỉ lưu SHA trong `.env` / Render Env Var; không log key thô.
- Đăng nhập giới hạn theo IP + rate limit; bật `ADMIN_IP_ALLOWLIST` nếu có IP tĩnh.
- Đổi admin key = chạy lại `tools/new-admin.js` và cập nhật `ADMIN_KEY_SHA256`,
  sau đó restart service. Token admin cũ sẽ vẫn sống tới khi hết hạn; đổi luôn
  `ADMIN_SESSION_SECRET` để huỷ toàn bộ token ngay.
- Rate limit API loader: init 30/phút, stream 120/phút, loader 60/phút.

---

## 6. Key & HWID

- User key thô **không** được lưu. `store.js` lưu `sha256(KEY_PEPPER:user-key:key)`.
- HWID lưu dạng `sha256(HWID_PEPPER:hwid:hwid)`, không lưu ID gốc.
- Mỗi key có `maxDevices` (1–20), `expiresAt`, `banned`, `uses`, `lastUsedAt`.
- So sánh admin key, SHA cuốn chiếu và chữ ký dùng `crypto.timingSafeEqual`.
- `hash-key.js` dùng cho admin key; user key do Admin Panel sinh và lưu hash.

Đổi `KEY_PEPPER`/`HWID_PEPPER` sẽ làm toàn bộ key/thiết bị cũ không còn khớp.
Hãy backup database và lên kế hoạch migrate trước khi đổi.

---

## 7. Self-ping 5 phút

Trong `server.js`, khi `PUBLIC_URL` được đặt:

```js
setTimeout(ping, 15000);
setInterval(ping, SELF_PING_MS); // mặc định 300000 ms
```

Server gọi `GET /health` mỗi 5 phút trong lúc process còn chạy.

**Quan trọng:** Render Free có thể cho process **ngủ**. Khi đã ngủ, timer trong
process cũng ngủ, nên self-ping nội bộ không đánh thức được chính nó. Dùng thêm
một nguồn ngoài:

- UptimeRobot HTTP monitor → `https://.../health`, 5 phút (miễn phí, khuyến nghị).
- VPS luôn bật: `./scripts/keepalive.sh https://your-service.onrender.com`
- GitHub Actions: thêm secret `HASHLAB_PUBLIC_URL`, workflow có sẵn. GitHub cron
  có thể bị trễ vài phút.

---

## 8. Lưu trữ trên Render Free

`data/db.json`, `payloads/*.lua` và audit nằm trên filesystem cục bộ. Render Free
là **ephemeral**: deploy/restart có thể làm mất dữ liệu. Chọn một trong:

1. Render Disk (gói trả phí) + `DATA_DIR=/var/data` và `PAYLOAD_DIR=/var/data/payloads`.
2. Lưu DB ra ngoài (Supabase/Postgres/Upstash) — cần viết thêm adapter.
3. Backup định kỳ `data/db.json` + `payloads/` ra nơi khác.
4. Với production thật, dùng VPS + persistent disk.

Kit này chủ ý giữ zero-database để dễ chạy thử. Đừng coi JSON store là nguồn dữ
liệu giao dịch cho hàng chục nghìn key.

---

## 9. Giới hạn bảo mật (đọc kỹ)

- **Client không đáng tin.** Attacker kiểm soát máy có thể dump chunk, hook
  `loadstring`, đọc `HashLabKey`, patch bootstrap hoặc tự gọi API.
- **Salt trong bootstrap có thể bị trích xuất.** HMAC chỉ phát hiện sửa gói tin
  ngẫu nhiên; không chống client bị kiểm soát. Muốn mạnh hơn: dùng chữ ký bất
  đối xứng (Ed25519) và chỉ đưa public key xuống client.
- **HWID do client cung cấp** nên có thể bị giả. Nó giúp quản lý thiết bị, không
  phải bằng chứng tuyệt đối.
- **Chống replay** nằm ở server: mỗi SHA chỉ dùng một lần, phiên hết hạn sau
  `SESSION_TTL_MS`. Đúng.
- **Không gửi toàn bộ payload** một lần, nhưng attacker kiên nhẫn vẫn có thể dump
  tất cả chunk đã chạy. Obfuscation chỉ làm chậm.
- **Giữ quyết định quan trọng trên server**: nếu logic “chất xám” có thể chạy như
  API và client chỉ nhận kết quả, hãy chọn kiến trúc đó.
- Chỉ kiểm thử trên hệ thống bạn sở hữu/được cấp phép.

---

## 10. Kiểm tra nhanh sau deploy

```bash
curl -s https://YOUR.onrender.com/health
curl -s https://YOUR.onrender.com/loader/bootstrap | head -n 5
curl -s -X POST https://YOUR.onrender.com/api/init \
  -H 'Content-Type: text/plain' \
  --data 'key=KEY-CUA-BAN&hwid=test-device'
```

Kỳ vọng: `/health` → `{"ok":true}`; bootstrap chứa `local CONFIG` và
URL đúng; init trả `ok=1`, `session=...`, `sha=...` hoặc lỗi rõ ràng.

Nếu thấy `ok=0` + `error=...`, đọc audit log trong Admin để biết lý do
(key sai, hết hạn, bị ban, vượt thiết bị, sai SHA cuốn chiếu).
