# HashLab Anti-Crack — Render API + Lua Loader

Bộ kit thật, chạy được độc lập:

- **Render API** (Node.js 20+ + Express 5) giữ payload, key và quyết định cấp quyền.
- **Rolling SHA-256**: mỗi chặng cần SHA của chặng trước; SHA cũ bị huỷ ngay.
- **HMAC-SHA256** trên từng chunk; client kiểm tra trước khi chạy.
- **Admin panel** `/admin`: thêm/ban/xoá key, reset thiết bị, upload/xoá/đặt payload mặc định, audit log.
- **Admin key chỉ lưu SHA-256** trong `ADMIN_KEY_SHA256`; user key lưu dạng SHA-256 + pepper.
- **Tự khởi động an toàn**: thiếu secret thì tự sinh, lưu `data/secrets.json`; lần đầu còn tự sinh admin key và in trong Render Logs.
- **Self-ping mỗi 5 phút** trong process + script/GitHub Action ping bên ngoài.
- **Loader Lua** phía người dùng chỉ cần dán key và load `/loader/bootstrap`.
- **Chống soi source**: trình duyệt nhận HTML rác; bootstrap được làm rối, xoá hết comment, chỉ giữ header `--[[ ]]`.
- **Chia chunk an toàn**: không cắt giữa `function`/`if`; payload có `local` cấp cao nhất được gửi trọn 1 chunk.
- **0 lỗ hổng npm audit** với Express 5.1+ (kiểm tra lại bằng `npm audit`).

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
│   ├── loader.js             # init / stream / rolling SHA / bootstrap
│   ├── lua-tools.js          # tokenizer Lua, kiểm tra khối, tách chunk an toàn
│   ├── lua-obfuscator.js     # bộ làm rối bootstrap tự viết
│   ├── browser-guard.js      # trình duyệt → HTML rác
│   ├── decoy.js              # trang HTML rác ngẫu nhiên
│   ├── security.js           # hash, HMAC, token
│   ├── secret-store.js       # resolve env → file, tự sinh admin key lần đầu
│   └── store.js              # JSON store, key/file/audit
├── admin/index.html          # Admin panel một trang (+ phân tích chunk)
├── client/
│   ├── loader.lua            # LOCAL SCRIPT phát cho người dùng
│   ├── bootstrap.lua         # phần thân được ghép server-side
│   ├── protected_env.lua     # môi trường cô lập
│   └── sha256.lua            # SHA-256 + HMAC thuần Lua
├── payloads/example.lua      # payload mẫu 7 chặng (marker --@@CHUNK)
├── tools/
│   ├── hash-key.js           # SHA-256 của một key
│   ├── new-admin.js          # sinh admin key mới
│   └── obfuscate.js          # CLI làm rối một file Lua
├── scripts/keepalive.sh      # ping ngoài mỗi 5 phút
├── .github/workflows/keepalive.yml
├── render.yaml
└── .env.example
```

---

## 2. Chạy local

```bash
npm install
cp .env.example .env     # có thể để trống các secret khi thử local

# Khuyến nghị: sinh bí mật thật ngay từ đầu
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # LÀM 4 LẦN
node tools/new-admin.js                                                    # admin key + hash

# Điền .env (tuỳ chọn nếu muốn tự sinh):
# KEY_PEPPER, HWID_PEPPER, CLIENT_VERIFY_SALT, ADMIN_SESSION_SECRET
# ADMIN_KEY_SHA256 (lấy từ tools/new-admin.js)
# PUBLIC_URL=http://localhost:3000
# SEED_DEMO_KEY=1  ← chỉ để test nhanh

npm start
```

Nếu để trống secret, server tự sinh và lưu `data/secrets.json`. Nếu chưa có
`ADMIN_KEY_SHA256`, lần chạy đầu server in **admin key** ra console và ghi
`data/SETUP_ADMIN_KEY.txt`. Mở:

- Admin panel: <http://localhost:3000/admin>
- Health: <http://localhost:3000/health>
- Bootstrap: <http://localhost:3000/loader/bootstrap> (hoặc `/loader/bootstrap.lua`)

Nếu bật `SEED_DEMO_KEY=1`, console sẽ in một key demo. **Tắt biến này và xoá key demo
trước khi lên production.**

---

## 3. Deploy Render

### Cách nhanh nhất (không cần điền env trước)

1. Push thư mục này lên một repo **Private** (không commit `.env`).
2. Render → **New +** → **Web Service** → chọn repo.
   - Build: `npm install`
   - Start: `npm start`
   - Health check: `/health`
   - Runtime: Node 20+ (Render tự đọc `package.json`)
3. Deploy. Nếu chưa có secret, server **vẫn chạy** và tự sinh:
   - `KEY_PEPPER`, `HWID_PEPPER`, `CLIENT_VERIFY_SALT`, `ADMIN_SESSION_SECRET`
     → lưu `data/secrets.json`.
   - Admin key → **in trong Render Logs** và ghi `data/SETUP_ADMIN_KEY.txt`.
4. Mở **Logs**, tìm dòng `Admin key: ADM-...`. Đăng nhập `/admin` bằng key đó.
5. Tạo key người dùng, upload payload. Sửa `API_URL` trong `client/loader.lua`.

`PUBLIC_URL` không bắt buộc: server tự dùng `RENDER_EXTERNAL_URL`. `/health` trả
`"setup":"auto-fallback"` khi đang dùng bí mật tự sinh.

> **Render Free restart/redeploy có thể xoá filesystem.** Khi đó secret tự sinh
> thay đổi và key cũ không còn khớp. Với production, hãy chuyển sang env vars
> cố định (dưới đây) và/hoặc gắn Render Disk.

### Cấu hình env cố định (khuyến nghị production)

```bash
node tools/new-admin.js
# Lưu admin key thô vào password manager.
# Lấy dòng ADMIN_KEY_SHA256=... để dán vào Render.

openssl rand -hex 32   # KEY_PEPPER
openssl rand -hex 32   # HWID_PEPPER
openssl rand -hex 32   # CLIENT_VERIFY_SALT
openssl rand -hex 32   # ADMIN_SESSION_SECRET
```

Render → service → **Environment**:

| Biến | Giá trị |
|---|---|
| `ADMIN_KEY_SHA256` | hash 64 hex từ `node tools/new-admin.js` |
| `KEY_PEPPER` | chuỗi random 64 ký tự |
| `HWID_PEPPER` | chuỗi random 64 ký tự |
| `CLIENT_VERIFY_SALT` | chuỗi random 64 ký tự |
| `ADMIN_SESSION_SECRET` | chuỗi random 64 ký tự |
| `PUBLIC_URL` | domain Render (không bắt buộc) |
| `REQUIRE_ENV_SECRETS` | `1` khi đã đủ env — thiếu là dừng, không fallback |

Rồi **Manual Deploy → Clear build cache & deploy**. Kiểm tra
`PUBLIC_URL/health` trả `"ok":true` và `"setup":"env"`.

`render.yaml` đi kèm đã tạo sẵn các secret bằng `generateValue`, nên Blueprint
cũng chạy được mà không cần nhập tay. Admin key vẫn tự sinh ở lần đầu nếu
`ADMIN_KEY_SHA256` chưa có.

### Cách B — Web Service thủ công

- Build: `npm install`
- Start: `npm start`
- Health check path: `/health`
- Runtime: Node 20+
- **Không** đặt admin key thô trong mã, repo hay biến `NEXT_PUBLIC_*`.

---

### 🔧 Lỗi đã gặp: `[FATAL] Thiếu biến môi trường KEY_PEPPER`

Đây là thông báo cũ khi service chạy production mà chưa có secret. Bản **1.1.0**
đã sửa: server tự sinh bí mật và tự sinh admin key thay vì dừng. Có 2 cách xử lý:

**Cách 1 — deploy bản mới (nhanh):**
1. Tải ZIP mới trên trang HashLab (mục Deploy kit) và push lại repo.
2. Render → **Manual Deploy** (có thể Clear build cache).
3. Mở Logs, lấy `Admin key: ADM-...` → đăng nhập `/admin`.

**Cách 2 — điền env cho bản cũ (Render Environment):**

```
KEY_PEPPER=<openssl rand -hex 32>
HWID_PEPPER=<openssl rand -hex 32>
CLIENT_VERIFY_SALT=<openssl rand -hex 32>
ADMIN_SESSION_SECRET=<openssl rand -hex 32>
ADMIN_KEY_SHA256=<node tools/new-admin.js>
```

Sau đó **Manual Deploy → Deploy latest commit**. Nếu vẫn báo thiếu, kiểm tra
biến đã lưu đúng service đang chạy và không có khoảng trắng thừa.

Sau khi đã đủ env, đặt `REQUIRE_ENV_SECRETS=1` để lần sau thiếu env sẽ báo lỗi
rõ ràng thay vì âm thầm tự sinh bí mật mới.

**Quên admin key:** thêm `RESET_ADMIN_KEY=1` vào Environment → deploy → lấy dòng
`Admin key: ADM-...` trong Logs → đăng nhập → **xoá biến `RESET_ADMIN_KEY`**.
Nếu để nguyên, mỗi lần restart key admin lại đổi. Cách khác: đặt
`ADMIN_KEY_SHA256` mới (từ `node tools/new-admin.js`) rồi deploy.

> Đổi pepper/salt sẽ làm key cũ và session cũ không còn hiệu lực. Khi chuyển từ
> tự sinh sang env, hãy tạo lại key người dùng (hoặc copy giá trị trong
> `data/secrets.json` nếu filesystem còn giữ).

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

`data/db.json`, `data/secrets.json`, `data/SETUP_ADMIN_KEY.txt`,
`payloads/*.lua` và audit nằm trên filesystem cục bộ. Render Free là **ephemeral**:
deploy/restart có thể làm mất dữ liệu. Chọn một trong:

1. Render Disk (gói trả phí) + `DATA_DIR=/var/data` và `PAYLOAD_DIR=/var/data/payloads`.
2. Lưu DB ra ngoài (Supabase/Postgres/Upstash) — cần viết thêm adapter.
3. Backup định kỳ `data/` + `payloads/` ra nơi khác.
4. Với production thật, dùng VPS + persistent disk.

Nếu **không** dùng env cho secret, hãy chắc chắn `DATA_DIR` nằm trên disk bền vững.
Nếu không, mỗi lần restart secret mới được sinh → key và admin key cũ không còn
hiệu lực. Đây là lý do env vars là lựa chọn khuyến nghị cho production.

Kit này chủ ý giữ zero-database để dễ chạy thử. Đừng coi JSON store là nguồn dữ
liệu giao dịch cho hàng chục nghìn key.

---

## 9. Đề xuất bảo mật & Giới hạn (v1.2.0)

- **Giữ quyết định trên Server**: Đừng xem obfuscation là bảo vệ mã nguồn. Loader
  làm chậm việc sao chép, nhưng khi mã chạy trên máy người dùng, họ vẫn có thể
  lưu hoặc sửa nó. Muốn giữ kín logic giá trị, hãy chạy nó phía server qua API.
- **Bỏ bí mật khỏi Client**: `CLIENT_VERIFY_SALT` hiện nằm trong loader để ký HMAC
  nhằm chống sửa gói tin (MITM cơ bản). Nó **không chống được** chủ máy vì họ có
  thể trích xuất salt này. *Cải tiến (nâng cao)*: Dùng chữ ký bất đối xứng (Ed25519).
  Server ký bằng khoá riêng, client chỉ chứa khoá công khai để xác minh. Do thư
  viện Ed25519 thuần Lua khá nặng, kit này giữ lại HMAC cho nhẹ, nhưng bạn nên
  biết giới hạn của nó.
- **Quản lý Phiên (Session Token)**: Không gửi License Key trong từng request tải chunk.
  Bản 1.2.0 đã xoá `key` khỏi `/api/stream`. Xác thực một lần ở `/init`, sau đó cấp
  token phiên (`session`) ngẫu nhiên, thời hạn ngắn, trói buộc với file.
- **HWID là rủi ro định danh**: `gethwid()` hay `GetClientId()` có thể bị giả mạo.
  Kit chỉ lưu hash của HWID (cộng pepper). Nếu không thật sự cần giới hạn thiết bị,
  hãy tắt tính năng này để bảo vệ quyền riêng tư người dùng.
- **HTTPS Only**: Bản 1.2.0 từ chối toàn bộ request HTTP thường tại server. Phải
  cấu hình URL trong loader là `https://`.
- **Luôn giả định Client bị kiểm soát**: Attacker có thể dump chunk đã nhận,
  hook `loadstring`, đọc `HashLabKey`, hoặc patch tiến trình. Đừng đặt Admin Key
  hay bất kỳ token vận hành nào vào payload Lua.

---

## 10. Chia chunk an toàn — fix lỗi `Expected 'end'`

Triệu chứng cũ:

```
[HashLab] Lỗi biên dịch chunk: hashlab/chunk1:99: Expected 'end'
(to close 'function' at line 95), got <eof>
```

Nguyên nhân: bản ≤ 1.1.0 chia payload theo **số dòng** khi file không có marker,
nên cắt ngang một `function`. Bản **1.1.1** thay hoàn toàn cách chia:

| Tình huống | Cách server xử lý |
|---|---|
| Có marker `--@@CHUNK 50` | Chia theo marker (chỉ nhận marker là comment thật, không nhầm trong long string). Section thiếu cân bằng được gộp với section kế tiếp. |
| Không marker, không có `local` cấp cao nhất | Tự tách tại ranh giới khối Lua cấp cao nhất (sau `end`/`until`/câu lệnh đã đóng, khi token kế tiếp mở câu lệnh mới). Tối đa `CHUNK_COUNT` chunk. |
| Có `local` cấp cao nhất | Gửi **trọn 1 chunk** (100%). `local` không sống xuyên chunk nên đây là cách duy nhất giữ đúng ngữ nghĩa Lua gốc. |
| Payload chỉ là một khối lớn / không có ranh giới an toàn | Gửi trọn 1 chunk. |

Vì sao `local` cấp cao nhất phải gửi trọn? Mỗi chunk là một hàm Lua được
`loadstring` riêng. `local x` ở chunk 1 không tồn tại trong chunk 2. Muốn chia
nhiều chunk, hãy dùng `_M.state` (protected env) hoặc biến toàn cục trong env —
giống `payloads/example.lua`. Biến toàn cục và `function foo()` ở cấp cao nhất
sống xuyên chunk vì cùng ghi vào protected env.

Admin hiển thị kế hoạch chia chunk ngay khi lưu file và có nút **Kiểm tra chunk**
(`POST /admin/api/files/analyze`) — không cần upload trước.

Chẩn đoán nhanh khi loader báo lỗi biên dịch: lỗi bây giờ ghi rõ
`chunk X/Y (tên-file, phần trăm)`. Nếu payload thật sự thiếu `end` hoặc sai cú pháp
Luau, sửa payload rồi upload lại. Nếu bạn đang chạy bản cũ trên Render, deploy
lại bản 1.1.1 rồi upload lại file.

---

## 11. Chống soi source bằng trình duyệt

`BROWSER_GUARD` (mặc định `on`):

| Giá trị | Hành động |
|---|---|
| `on` | Request giống điều hướng tài liệu của trình duyệt tới `/loader/*` → **trang HTML rác ngẫu nhiên** (không chứa code, salt, tên file hay payload thật). `view-source:` cũng nhận trang này. |
| `strict` | Mọi `User-Agent` trình duyệt đều nhận trang rác. Chặn luôn `fetch()` trong devtools, nhưng có thể chặn nhầm executor dùng UA Chrome. |
| `off` | Tắt guard (chỉ dùng khi debug). |

- `/robots.txt` trả `Disallow: /`; trang rác có `noindex, nofollow, noarchive`.
- Client Lua (Roblox `HttpGet` → `Roblox/WinInet`, `http_request`, `syn.request`,
  `curl`, `http_request` của LuaSocket...) có UA không phải trình duyệt nên vẫn
  nhận Lua. Nếu executor của bạn dùng UA Chrome, thêm vào
  `CLIENT_UA_ALLOWLIST=MyExecutor` hoặc đặt `BROWSER_GUARD=on`/`off`.
- Khi `BROWSER_GUARD=strict`, muốn test bằng trình duyệt thì tạm đặt `off`, hoặc
  dùng `curl` (không có UA trình duyệt).
- Trang rác có script chặn `F12`, `Ctrl+U`, `Ctrl+Shift+I/J/C`, chuột phải — chỉ
  mang tính làm khó chịu, không phải bảo mật.

**Giới hạn:** thứ gì chạy trong trình duyệt cũng có thể bị vượt qua. `fetch()`
trong devtools có UA Chrome nhưng không có `Sec-Fetch-Dest: document` nên với
`on` vẫn nhận Lua; đặt `strict` để chặn. Người dùng thành thạo chỉ cần đổi UA
bằng curl là lấy được blob. Guard chỉ ngăn người xem thông thường.

---

## 12. Làm rối loader (obfuscator tự viết)

`OBFUSCATE_LOADER=1` (mặc định). Mỗi lần khởi động, `GET /loader/bootstrap` trả:

```
--[[ HashLab secure loader v1.1.1 · bootstrap tự động · ... · chỉ giữ comment này ]]
local a={"....hex....","...."); local o={...}; local h="" ...
... giải mã ... (loadstring or load)(table.concat(b),"@hashlab/secure")
```

- **Xoá toàn bộ comment** (ngắn và dài) khỏi code trước khi đóng gói; chỉ còn
  đúng một comment `--[[ ... ]]` ở đầu để nhận diện.
- Tokenize Lua/Luau để không xoá nhầm `--` nằm trong chuỗi.
- Cộng byte modulo 256 với khóa ngẫu nhiên, hex hoá, cắt thành 3–5 mảnh,
  xáo thứ tự và giấu trong bảng Lua; wrapper nhỏ giải mã rồi `load`.
- Cache theo nội dung; restart server sẽ sinh obfuscation mới.
- `OBFUSCATE_LOADER=0` để trả nguyên bootstrap khi debug (có đầy đủ comment).
- `client/loader.lua` (local script) không tự làm rối. Muốn làm rối thêm:
  `node tools/obfuscate.js client/loader.lua -o client/loader.obf.lua`
  (nhớ rà lại chỗ dán key; CLI sẽ xoá comment hướng dẫn).

**Không phải mã hoá.** Attacker hook `loadstring`/`load`, dump bộ nhớ hoặc chạy
`/loader/bootstrap` bằng `curl` sẽ có được source sau khi giải mã. Đừng đặt
admin key hay secret vĩnh viễn trong bootstrap. `CLIENT_VERIFY_SALT` và
`/api/init` vẫn nằm trong tầm với của client bị kiểm soát.

---

## 13. Kiểm tra nhanh sau deploy

```bash
curl -s https://YOUR.onrender.com/health
curl -s https://YOUR.onrender.com/loader/bootstrap | head -n 5
curl -s -X POST https://YOUR.onrender.com/api/init \
  -H 'Content-Type: text/plain' \
  --data 'key=KEY-CUA-BAN&hwid=test-device'
```

Kỳ vọng: `/health` → `{"ok":true, ... "loaderGuard":"on","loaderObfuscated":true}`;
bootstrap bắt đầu bằng `--[[ HashLab secure loader ...` và chỉ có đúng một dòng
chứa `--` (header); init trả `ok=1`, `session=...`, `sha=...`, `chunking=markers|auto|single`.

```bash
# Trình duyệt (hoặc thẻ trình duyệt) → HTML rác
curl -s -A 'Mozilla/5.0 (Windows NT 10.0) Chrome/126.0' -H 'Accept: text/html' \
  -H 'Sec-Fetch-Dest: document' -H 'Sec-Fetch-Mode: navigate' \
  https://YOUR.onrender.com/loader/bootstrap | head -c 80
# → <!doctype html> ...

# Client HTTP thường → Lua đã làm rối
curl -s -A 'Roblox/WinInet' https://YOUR.onrender.com/loader/bootstrap | head -c 80
# → --[[ HashLab secure loader v1.1.1 ...
```

Kiểm tra chunk mà không cần chạy loader: trong Admin bấm **Kiểm tra chunk** sau khi
dán payload, hoặc:

```bash
curl -s -X POST https://YOUR.onrender.com/admin/api/files/analyze \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"example","content":"print(1)\nprint(2)"}'
```

Nếu thấy `ok=0` + `error=...`, đọc audit log trong Admin để biết lý do
(key sai, hết hạn, bị ban, vượt thiết bị, sai SHA cuốn chiếu).
