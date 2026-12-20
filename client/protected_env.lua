--[[ =====================================================================
  protected_env.lua — môi trường cô lập cho các chunk tải từ server.
  v1.4.1: bổ sung TweenInfo/Vector2/Rect/... + Notify helper, không print spam
  - Các chunk dùng chung bảng ẩn `_M`, nên phải chạy đúng thứ tự.
  - Không ghi biến ra getgenv()/_G của người dùng.
  - getmetatable(env) bị khoá bằng __metatable.
===================================================================== ]]

local function createProtectedEnv()
  local state = {}

  -- Helper lấy global Roblox an toàn (có thể nil ở môi trường test Node)
  local function gv(name)
    local ok, val = pcall(function() return rawget(_G, name) end)
    if ok and val ~= nil then return val end
    -- thử _G[name] trực tiếp (executor thường gắn vào _G)
    local ok2, v2 = pcall(function() return _G[name] end)
    return ok2 and v2 or nil
  end

  local allowed = {
    string = string, table = table, math = math, os = os, utf8 = utf8,
    tostring = tostring, tonumber = tonumber, type = type, typeof = typeof,
    pairs = pairs, ipairs = ipairs, next = next, select = select,
    pcall = pcall, xpcall = xpcall, error = error, assert = assert,
    print = print, warn = warn, unpack = unpack or table.unpack,
    setmetatable = setmetatable, getmetatable = getmetatable,
    rawget = rawget, rawset = rawset, rawequal = rawequal,
    loadstring = loadstring, load = load, setfenv = setfenv, getfenv = getfenv,
    tick = tick, time = time, wait = wait, task = task, spawn = spawn, delay = delay,
    coroutine = coroutine,
    game = game, workspace = workspace,
    -- Roblox datum globals — thiếu TweenInfo là nguyên nhân lỗi hashlab/chunk1:147
    TweenInfo = TweenInfo or gv("TweenInfo"),
    Vector3 = Vector3 or gv("Vector3"),
    Vector2 = Vector2 or gv("Vector2"),
    CFrame = CFrame or gv("CFrame"),
    Color3 = Color3 or gv("Color3"),
    ColorSequence = ColorSequence or gv("ColorSequence"),
    NumberSequence = NumberSequence or gv("NumberSequence"),
    NumberRange = NumberRange or gv("NumberRange"),
    UDim = UDim or gv("UDim"),
    UDim2 = UDim2 or gv("UDim2"),
    Rect = Rect or gv("Rect"),
    Region3 = Region3 or gv("Region3"),
    Ray = Ray or gv("Ray"),
    Random = Random or gv("Random"),
    DateTime = DateTime or gv("DateTime"),
    BrickColor = BrickColor or gv("BrickColor"),
    Enum = Enum or gv("Enum"),
    Instance = Instance or gv("Instance"),
    -- services shortcuts (để payload không phải GetService nhiều lần)
    -- nhưng vẫn cho phép game:GetService
    require = require, getgenv = getgenv,
  }

  -- HashLab Notify helper — thay thế print spam
  -- Dùng: Notify("Title","Text",1) hoặc HashLabNotify("Text")
  local function doNotify(title, text, duration)
    pcall(function()
      local sg = game and game:GetService("StarterGui")
      if sg then
        sg:SetCore("SendNotification", {
          Title = tostring(title or "HashLab"),
          Text = tostring(text or ""),
          Duration = tonumber(duration or 1) or 1
        })
      end
    end)
  end

  -- expose Notify trong allowed để mọi chunk đều dùng được
  allowed.Notify = function(a,b,c)
    -- linh hoạt: Notify("text") hoặc Notify("Title","Text",duration)
    if c ~= nil then
      return doNotify(a,b,c)
    elseif b ~= nil then
      return doNotify("HashLab notify", b, 1)
    else
      return doNotify("HashLab notify", a, 1)
    end
  end
  allowed.HashLabNotify = allowed.Notify

  local sandbox = {}

  local mt = {
    __index = function(_, key)
      if key == "_M" then return state end
      if key == "__HashLab" then return true end
      if key == "Notify" or key == "HashLabNotify" or key == "NotifyHashLab" then
        return allowed.Notify
      end
      return allowed[key]
    end,
    __newindex = function(target, key, value)
      rawset(target, key, value)
    end,
    __metatable = "HashLab.Protected.v1",
  }

  return setmetatable(sandbox, mt)
end
