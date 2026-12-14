--[[ =====================================================================
  LOCAL SCRIPT — người dùng chỉ cần dán key vào giữa cặp ngoặc mở/đóng.

  Cách hoạt động:
    1. Ghi key tạm vào getgenv().HashLabKey (không lưu xuống file).
    2. Tải bootstrap từ Render: /loader/bootstrap.
    3. Bootstrap xác thực key, nhận chunk SHA cuốn chiếu và chạy.

  Sửa API_URL thành domain Render của bạn. Không đặt admin key ở đây.
===================================================================== ]]

getgenv().HashLabKey = ([[ nhap-key-o-day ]]):gsub("%s+", "")

local API_URL = "https://your-service.onrender.com"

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

local fn, compileError = loadstring and loadstring(source) or load(source)
assert(fn, "[HashLab] Bootstrap không hợp lệ: " .. tostring(compileError))
fn()
