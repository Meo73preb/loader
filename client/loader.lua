--[[ =====================================================================
  LOCAL SCRIPT — người dùng chỉ cần dán key vào giữa cặp ngoặc mở/đóng.

  Cách hoạt động:
    1. Ghi key tạm vào getgenv().HashLabKey (không lưu xuống file).
    2. Tải bootstrap từ Vercel: /loader/bootstrap.
    3. Bootstrap xác thực key, nhận chunk SHA cuốn chiếu và chạy.

  Sửa API_URL thành domain Vercel của bạn. Không đặt admin key ở đây.
===================================================================== ]]

getgenv().HashLabKey = ([[ nhap-key-o-day ]]):gsub("%s+", "")

-- Dùng HTTPS. Dùng HTTPS trực tiếp; tránh redirect http → https; nhiều HTTP client làm mất
-- POST body khi bị 301 nên bootstrap cũng tự nâng lên https.
local API_URL = "https://your-project.vercel.app"

-- Hỗ trợ nhiều môi trường: executor => http_request => Roblox HttpService
local function fetchText(url)
  if type(http_request) == "function" then
    local ok, response = pcall(http_request, { Url = url, Method = "GET" })
    if ok and type(response) == "table" and response.Body then return response.Body end
    local okUrl, raw = pcall(http_request, url)
    if okUrl and type(raw) == "string" then return raw end
  end
  if syn and type(syn.request) == "function" then
    local ok, response = pcall(syn.request, { Url = url, Method = "GET" })
    if ok and type(response) == "table" and response.Body then return response.Body end
  end
  if type(request) == "function" then
    local ok, response = pcall(request, { Url = url, Method = "GET" })
    if ok and type(response) == "table" and response.Body then return response.Body end
  end
  if game then
    local ok, response = pcall(function()
      return game:GetService("HttpService"):RequestAsync({ Url = url, Method = "GET" })
    end)
    if ok and type(response) == "table" and response.Body then return response.Body end
  end
  return nil
end

local source = fetchText(API_URL .. "/loader/bootstrap")
assert(source and #source > 100, "[HashLab] Không tải được bootstrap từ server.")

-- Server có thể trả trang HTML rác cho trình duyệt (BROWSER_GUARD).
-- Nếu client của bạn nhận HTML, hãy đặt BROWSER_GUARD=on (hoặc off) trên Vercel
-- hoặc thêm UA của executor vào CLIENT_UA_ALLOWLIST.
if source:match("^%s*<!DOCTYPE") or source:match("^%s*<%a") then
  error("[HashLab] Server trả về HTML thay vì bootstrap (trình duyệt bị chặn hoặc UA của client bị lọc). Kiểm tra BROWSER_GUARD / CLIENT_UA_ALLOWLIST trên Vercel.", 0)
end

local fn, compileError = loadstring and loadstring(source) or load(source)
assert(fn, "[HashLab] Bootstrap không hợp lệ: " .. tostring(compileError))
fn()
