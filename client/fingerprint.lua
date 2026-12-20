--[[ =====================================================================
  fingerprint.lua — thu thập dấu vân tay thiết bị từ nhiều nguồn.
  Kết quả cuối cùng là SHA-256 của tổng hợp các tín hiệu → gửi lên server.

  Nguồn theo thứ tự ưu tiên:
    1. gethwid()           — executor cung cấp (Synapse, Fluxus, Delta…)
    2. syn.get_hwid()      — Synapse X
    3. RbxAnalyticsService:GetClientId() — Roblox analytics ID
    4. HttpService:GenerateGUID(false)  — GUID ngẫu nhiên mỗi phiên
    5. Filesystem probe    — tạo file marker trong workspace executor
    6. getfingerprint()    — một số executor cung cấp hàm này

  Tín hiệu yếu (GUID, filesystem) chỉ bền trong phiên hoặc cho tới khi
  người dùng xoá file. HWID cũng có thể bị giả. Server chỉ lưu hash
  có pepper, không lưu giá trị gốc. Xem README phần 9 về rủi ro.

  API:
    DeviceFingerprint.collect()  → chuỗi raw ghép từ nhiều nguồn
    DeviceFingerprint.hash()     → SHA-256 hex 64 ký tự (cần Sha256 đã load)
===================================================================== ]]

local DeviceFingerprint = {}

local genv = (type(getgenv) == "function" and getgenv()) or _G

local function safe(fn)
  local ok, result = pcall(fn)
  if ok and result and tostring(result) ~= "" then return tostring(result) end
  return nil
end

local function probe(name, fn)
  local value = safe(fn)
  if value then return name .. ":" .. value end
  return nil
end

local FS_MARKER_PATH = ".hashlab/.device_id"

local function filesystemId()
  if type(readfile) ~= "function" or type(writefile) ~= "function" then return nil end

  local existing = safe(function()
    if type(isfile) == "function" and isfile(FS_MARKER_PATH) then
      return readfile(FS_MARKER_PATH)
    end
    return nil
  end)

  if existing and #existing >= 16 then return existing end

  local newId
  if type(game) == "userdata" then
    local ok, svc = pcall(function() return game:GetService("HttpService") end)
    if ok and svc and type(svc.GenerateGUID) == "function" then
      newId = safe(function() return svc:GenerateGUID(false) end)
    end
  end

  if not newId then
    local parts = {}
    for i = 1, 32 do
      parts[i] = string.format("%x", math.random(0, 15))
    end
    newId = table.concat(parts)
  end

  safe(function()
    if type(makefolder) == "function" and type(isfolder) == "function" then
      if not isfolder(".hashlab") then makefolder(".hashlab") end
    end
    writefile(FS_MARKER_PATH, newId)
  end)

  return newId
end

function DeviceFingerprint.collect()
  local signals = {}

  local function add(value)
    if value then signals[#signals + 1] = value end
  end

  add(probe("hwid", function()
    if type(gethwid) == "function" then return gethwid() end
    return nil
  end))

  add(probe("syn_hwid", function()
    if syn and type(syn.get_hwid) == "function" then return syn.get_hwid(0) end
    return nil
  end))

  add(probe("fingerprint", function()
    if type(getfingerprint) == "function" then return getfingerprint() end
    return nil
  end))

  add(probe("analytics", function()
    if type(game) ~= "userdata" then return nil end
    return game:GetService("RbxAnalyticsService"):GetClientId()
  end))

  add(probe("guid", function()
    if type(game) ~= "userdata" then return nil end
    return game:GetService("HttpService"):GenerateGUID(false)
  end))

  local fsId = filesystemId()
  if fsId then add("fs:" .. fsId) end

  add(probe("user", function()
    if type(game) ~= "userdata" then return nil end
    local player = game:GetService("Players").LocalPlayer
    if player then return tostring(player.UserId) end
    return nil
  end))

  if genv and genv.HashLabDevice then
    add("custom:" .. tostring(genv.HashLabDevice))
  end

  if #signals == 0 then
    add("fallback:" .. tostring(os.time()) .. "." .. tostring(math.random(100000, 999999)))
  end

  return table.concat(signals, "|")
end

function DeviceFingerprint.hash()
  local raw = DeviceFingerprint.collect()
  if type(Sha256) == "table" and type(Sha256.hex) == "function" then
    return Sha256.hex(raw)
  end
  return raw
end
