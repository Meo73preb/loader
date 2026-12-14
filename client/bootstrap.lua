--[[ =====================================================================
  bootstrap.lua — phần thân được server ghép sau sha256.lua và
  protected_env.lua thành nội dung của GET /loader/bootstrap.

  Luồng:
    0. Client dán key vào getgenv().HashLabKey
    1. Xin phiên /api/init  -> nhận session + dynamic SHA
    2. Gọi /api/stream     -> nhận chunk + HMAC signature
    3. Xác minh chữ ký bằng Sha256.hmac(...) (salt cấu hình server-side)
    4. Chạy chunk trong protected env, rồi xoá khỏi bộ nhớ
    5. SHA cũ bị server vô hiệu; chặng kế tiếp cần SHA mới
===================================================================== ]]

local CONFIG = {
  api = "__API_BASE__",
  entry = "__ENTRY_FILE__",
  verifySalt = "__CLIENT_SALT__",
}

-- Render bắt buộc HTTPS (HTTP bị 301, một số HTTP client làm mất POST body).
-- Tự nâng http:// thành https:// cho mọi host không phải localhost.
do
  local api = tostring(CONFIG.api or "")
  if api:match("^http://") and not api:match("^http://localhost") and not api:match("^http://127%.0%.0%.1") then
    api = api:gsub("^http://", "https://", 1)
    CONFIG.api = api
    print("[HashLab] Đã tự chuyển API sang HTTPS. Hãy sửa URL trong local script thành https:// để bảo vệ bước tải bootstrap.")
  end
  CONFIG.api = (CONFIG.api:gsub("/+$", ""))
end

local function log(...)
  print("[HashLab]", ...)
end

local genv = (getgenv and getgenv()) or _G

-- ============================================================
-- 1. LẤY KEY TỪ NGƯỜI DÙNG
-- ============================================================
local key = genv and (genv.HashLabKey or genv.HL_KEY)
if type(key) ~= "string" then
  error("[HashLab] Chưa có key. Hãy đặt getgenv().HashLabKey trước khi load.", 0)
end
key = key:gsub("%s+", "")
if #key < 6 then
  error("[HashLab] Key không hợp lệ.", 0)
end

-- ============================================================
-- 2. HWID — thay bằng hàm của môi trường bạn đang dùng
-- ============================================================
local function detectHwid()
  if type(gethwid) == "function" then
    local ok, value = pcall(gethwid)
    if ok and value and value ~= "" then return tostring(value) end
  end
  if syn and type(syn.get_hwid) == "function" then
    local ok, value = pcall(syn.get_hwid, 0)
    if ok and value and value ~= "" then return tostring(value) end
  end
  if game then
    local ok, value = pcall(function()
      return game:GetService("RbxAnalyticsService"):GetClientId()
    end)
    if ok and value and value ~= "" then return tostring(value) end
  end
  return tostring(genv and genv.HashLabDevice or "unknown-device")
end

local hwid = detectHwid()

-- ============================================================
-- 3. HTTP WRAPPER — hỗ trợ nhiều môi trường executor
-- ============================================================
local HttpService
if game then
  pcall(function() HttpService = game:GetService("HttpService") end)
end

local function statusOf(response)
  if type(response) ~= "table" then return 0 end
  return tonumber(response.StatusCode or response.Status or (response.Success and 200) or 0) or 0
end

local function httpPost(path, body)
  local url = CONFIG.api .. path
  local options = {
    Url = url,
    Method = "POST",
    Headers = {
      ["Content-Type"] = "text/plain",
      ["Accept"] = "text/plain",
      ["Connection"] = "keep-alive",
    },
    Body = body,
    Timeout = 60,
  }

  if type(http_request) == "function" then
    local ok, response = pcall(http_request, options)
    if ok and type(response) == "table" then return response end
    local okUrl, urlResponse = pcall(http_request, url, body)
    if okUrl and type(urlResponse) == "table" then return urlResponse end
  end
  if syn and type(syn.request) == "function" then
    local ok, response = pcall(syn.request, options)
    if ok and type(response) == "table" then return response end
  end
  if http and type(http.request) == "function" then
    local ok, response = pcall(http.request, options)
    if ok and type(response) == "table" then return response end
  end
  if type(request) == "function" then
    local ok, response = pcall(request, options)
    if ok and type(response) == "table" then return response end
  end
  if HttpService and type(HttpService.RequestAsync) == "function" then
    local ok, response = pcall(HttpService.RequestAsync, HttpService, options)
    if ok and type(response) == "table" then return response end
  end
  return nil
end

local function parseMeta(text)
  local meta = {}
  for name, value in tostring(text or ""):gmatch("([%w_]+)=([^\n]*)") do
    meta[name] = value
  end
  return meta
end

local function encode(value)
  return (tostring(value):gsub("[^%w%-_%.~]", function(character)
    return string.format("%%%02X", string.byte(character))
  end))
end

local function safeEqual(left, right)
  if type(left) ~= "string" or type(right) ~= "string" or #left ~= #right then
    return false
  end
  local difference = 0
  for index = 1, #left do
    difference = difference + math.abs(left:byte(index) - right:byte(index))
  end
  return difference == 0
end

local function report(percent, label)
  local ui = genv and genv.HashLabUI
  if type(ui) == "table" and type(ui.progress) == "function" then
    pcall(ui.progress, percent, label)
  end
end

-- ============================================================
-- 4. KHỞI TẠO PHIÊN
-- ============================================================
report(0, "Đang kết nối máy chủ xác thực...")
log("Đang kết nối " .. CONFIG.api .. " — nếu Render Free vừa ngủ, lần đầu có thể mất 30–60 giây.")

local initBody = table.concat({
  "key=" .. encode(key),
  "hwid=" .. encode(hwid),
  "file=" .. encode(CONFIG.entry or ""),
}, "&")

local initResponse = httpPost("/api/init", initBody)
if not initResponse then
  error("[HashLab] Không kết nối được server. Kiểm tra mạng / trạng thái Render.", 0)
end

local initMeta = parseMeta(initResponse.Body)
if statusOf(initResponse) ~= 200 or initMeta.ok ~= "1" then
  error("[HashLab] " .. tostring(initMeta.error or ("HTTP " .. statusOf(initResponse))), 0)
end

local session = initMeta.session
local dynamicSha = initMeta.sha
local totalSteps = tonumber(initMeta.steps) or 0
local interval = tonumber(initMeta.interval) or 40
local fileLabel = initMeta.file or CONFIG.entry

if not session or not dynamicSha then
  error("[HashLab] Server trả về phiên không hợp lệ.", 0)
end

-- ============================================================
-- 5. PROTECTED ENV — trạng thái dùng chung giữa các chunk
-- ============================================================
local env = createProtectedEnv()
if getmetatable(env) ~= "HashLab.Protected.v1" then
  error("[HashLab] Không thể tạo protected environment.", 0)
end

env.HL = {
  api = CONFIG.api,
  file = fileLabel,
  hwid = hwid,
  session = session,
  startedAt = os.time(),
  steps = {},
  hash = function(message) return Sha256.hex(tostring(message)) end,
}
env.HL.key = key

local function compile(code, name, fallbackName)
  if type(loadstring) == "function" then
    local ok, fn, err = pcall(loadstring, code, name)
    if ok and fn then
      if type(setfenv) == "function" then
        local attached = pcall(setfenv, fn, env)
        if not attached then return nil, "Không gắn được protected env." end
      end
      return fn
    end
    return nil, err or "Không thể biên dịch chunk."
  end
  if type(load) == "function" then
    local ok, fn, err = pcall(load, code, name, "t", env)
    if ok and fn then return fn end
    return nil, err or fallbackName
  end
  return nil, "Môi trường không hỗ trợ loadstring/load."
end

local function stepYielder()
  if task and type(task.wait) == "function" then task.wait(interval / 1000)
  elseif type(wait) == "function" then wait(interval / 1000)
  elseif type(genv.wait) == "function" then genv.wait(interval / 1000) end
end

-- ============================================================
-- 6. TẢI VÀ CHẠY TỪNG CHUNK
-- ============================================================
local chunkNumber = 0

while dynamicSha and dynamicSha ~= "-" do
  chunkNumber = chunkNumber + 1

  local body = table.concat({
    "key=" .. encode(key),
    "session=" .. encode(session),
    "sha=" .. encode(dynamicSha),
  }, "&")

  local response = httpPost("/api/stream", body)
  if not response then
    error("[HashLab] Mất kết nối ở chunk " .. tostring(chunkNumber) .. ".", 0)
  end

  local raw = tostring(response.Body or "")
  local metaText, chunk = raw:match("^(.-)\n@@CHUNK@@\n(.*)$")
  if not metaText then
    error("[HashLab] Phản hồi chunk sai định dạng.", 0)
  end

  local meta = parseMeta(metaText)
  if statusOf(response) ~= 200 or meta.ok ~= "1" then
    error("[HashLab] " .. tostring(meta.error or "Server từ chối chunk."), 0)
  end

  local percent = tonumber(meta.percent) or 0
  local signature = meta.sig or ""

  local expected = Sha256.hmac(
    CONFIG.verifySalt,
    chunk .. "|" .. tostring(percent) .. "|" .. session .. "|" .. dynamicSha
  )

  if not safeEqual(expected, signature) then
    error("[HashLab] Chữ ký chunk không hợp lệ. Dữ liệu có thể đã bị sửa.", 0)
  end

  local fn, compileError = compile(chunk, "@hashlab/chunk" .. chunkNumber)
  if not fn then
    error(string.format(
      "[HashLab] Lỗi biên dịch chunk %d/%s (%s, %s%%): %s — payload có thể chưa cân bằng 'end' hoặc đang dùng bản server cũ. Upload lại trong Admin (bản 1.1.1 tự tách an toàn, không cắt giữa function).",
      chunkNumber, tostring(totalSteps > 0 and totalSteps or "?"), tostring(fileLabel),
      tostring(percent), tostring(compileError)
    ), 0)
  end

  local ok, runError = pcall(fn)
  chunk = nil
  fn = nil

  if not ok then
    error(string.format(
      "[HashLab] Lỗi thực thi chunk %d/%s (%s): %s",
      chunkNumber, tostring(totalSteps > 0 and totalSteps or "?"), tostring(fileLabel), tostring(runError)
    ), 0)
  end

  if totalSteps > 0 then
    report(percent, string.format("chunk %d/%d · %s", chunkNumber, totalSteps, fileLabel))
    log(string.format("%d%% · chunk %d/%d", percent, chunkNumber, totalSteps))
  else
    report(percent, "chunk " .. tostring(chunkNumber))
  end

  local done = meta.done == "1" or meta.next == "-" or meta.next == nil
  if done then break end

  dynamicSha = meta.next
  stepYielder()
end

report(100, "Khởi chạy hoàn tất")
log("Đã chạy xong toàn bộ chunk. Key đã xác thực, phiên đã đóng.")
