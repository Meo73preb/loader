# Render Deploy Guide — HashLab Anti-Crack v1.4.1

## 1. Chuẩn bị repo

1. Đẩy thư mục đã fix lên GitHub (private khuyến nghị):
   ```bash
   cd hashlab-fixed
   git init
   git add .
   git commit -m "hashlab v1.4.1 hardened — render ready"
   git branch -M main
   git remote add origin https://github.com/<you>/hashlab-anticrack.git
   git push -u origin main
   ```

2. File quan trọng đã có sẵn:
   - `render.yaml` — Blueprint (đã harden)
   - `package.json` 1.4.0 (`engines node >=20.10`)
   - `server.js` (hardened headers, health minimal)
   - `.gitignore` (loại `data/`, `payloads/*.lua` trừ example)

---

## 2. Deploy bằng Blueprint (khuyến nghị)

1. Vào **https://dashboard.render.com → New → Blueprint**
2. Connect repo GitHub → Render tự đọc `render.yaml`
3. Đặt tên service: `hashlab-anticrack` (đã định nghĩa)
4. Region: `Singapore` — gần VN, latency thấp
5. **Apply** → Render sẽ tạo web service + tự sinh 4 secret:
   - `KEY_PEPPER`, `HWID_PEPPER`, `CLIENT_VERIFY_SALT`, `ADMIN_SESSION_SECRET`

6. Lần chạy đầu, xem **Logs**:
   ```
   ╔══════════════════════════════════════════════════════════════╗
   ║  ADMIN KEY ĐƯỢC SINH TỰ ĐỘNG — CHỈ HIỆN LẦN ĐẦU (v1.4)      ║
   ╚══════════════════════════════════════════════════════════════╝
     Admin key: ADM-xxxxxxx...
   ```
   Copy key này → đăng nhập `https://<your-service>.onrender.com/admin` → tạo key license đầu tiên.

7. **Ngay sau khi đăng nhập:**
   - Chạy local: `node tools/new-admin.js` để tạo admin key cố định, hoặc dùng key vừa sinh
   - Tính SHA: `node tools/hash-key.js "ADM-...."`
   - Vào Render → Environment → thêm `ADMIN_KEY_SHA256 = <64 hex>` → **Save**
   - (Tuỳ chọn) đặt `REQUIRE_ENV_SECRETS=1` để cấm auto-fallback — secret sẽ chỉ lấy từ env

---

## 3. Kiểm tra sau deploy

- `GET /health` → `{ok:true, service:"hashlab-anticrack", version:"1.4.0", time:"..."}`
- `GET /` → trang giới thiệu, không lộ defaultFile
- `GET /loader/bootstrap` bằng trình duyệt → nhận **decoy HTML** (không lộ Lua) ✓
- `GET /loader/bootstrap` bằng `curl -H "User-Agent: Roblox/WinInet"` → nhận Lua obfuscated ✓
- `GET /livekeep` → `ok=1` (dùng cho UptimeRobot)

---

## 4. Client sử dụng

Trong executor trước khi load:

```lua
getgenv().HashLabKey = "HL-XXXX-XXXX" -- key tạo trong Admin
loadstring(game:HttpGet("https://<your-service>.onrender.com/loader/bootstrap"))()
```

Loader sẽ tự:
1. fingerprint HWID
2. `POST /api/init` → session + sha
3. loop `POST /api/stream` → verify HMAC → chạy từng chunk trong protected env

---

## 5. Lưu ý Render Free

- **Ephemeral filesystem:** `data/db.json` & `data/secrets.json` mất khi redeploy/restart. Trên Free, phải đặt đủ 4 secret + `ADMIN_KEY_SHA256` trong Environment thì key license mới không mất.
- Muốn persistence thật: nâng lên **Starter** ($7/tháng) + **Add Disk** 1GB mount `/opt/render/project/src/data`
- **Ngủ đông:** Free ngủ sau 15 phút không request. Đã có `SELF_PING_MS=300000` (5 phút) nhưng nên thêm **UptimeRobot** cron `*/5 * * * * curl https://<your-service>.onrender.com/livekeep`

---

## 6. Biến môi trường quan trọng

| Biến | Mô tả | Khi nào đổi |
|---|---|---|
| `KEY_PEPPER`, `HWID_PEPPER` | Pepper băm key/HWID | Đổi = mọi key cũ vô hiệu |
| `CLIENT_VERIFY_SALT` | Salt HMAC chunk (nhúng vào bootstrap) | Đổi = bootstrap cũ hết hạn, phải load lại |
| `ADMIN_SESSION_SECRET` | Ký token admin | Đổi = mọi admin session logout |
| `OBFUSCATE_LOADER=1` | Bật obfuscation v3 | Tắt (0) khi debug |
| `OBFUSCATE_CHUNKS=1` | Obfuscate từng chunk (tốn CPU) | Chỉ bật nếu payload rất nhạy |
| `BROWSER_GUARD=on` | Chặn browser xem loader | `strict` chặn mạnh hơn, `off` tắt |
| `ADMIN_IP_ALLOWLIST` | Whitelist IP admin | Dùng khi admin IP tĩnh |

---

## 7. Rollback / Khắc phục

- Quên admin key: đặt `RESET_ADMIN_KEY=1` trong Environment → deploy → lấy key mới trong Logs → **xoá ngay biến đó** (nếu không mỗi restart sẽ đổi key)
- Payload lỗi `chunk X/Y ... thiếu end`: vào Admin → Files → Analyze → xem cảnh báo `payload.warning` → sửa file → upload lại
- Health 502: kiểm tra `package.json` engine Node 20, `buildCommand` chạy xong, `PORT` do Render cấp

---

*Đã test local Node 20.20.2. Mọi endpoint tương thích ngược với client cũ.*
