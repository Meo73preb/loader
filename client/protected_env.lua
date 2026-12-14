--[[ =====================================================================
  protected_env.lua — môi trường cô lập cho các chunk tải từ server.
  - Các chunk dùng chung bảng ẩn `_M`, nên phải chạy đúng thứ tự.
  - Không ghi biến ra getgenv()/_G của người dùng.
  - getmetatable(env) bị khoá bằng __metatable.

  LƯU Ý: đây là lớp giảm phơi bày, không phải ranh giới bảo mật tuyệt đối.
  Attacker có toàn quyền máy client vẫn có thể hook loadstring/setfenv.
===================================================================== ]]

local function createProtectedEnv()
  local state = {}

  local allowed = {
    string = string, table = table, math = math, os = os,
    tostring = tostring, tonumber = tonumber, type = type, typeof = typeof,
    pairs = pairs, ipairs = ipairs, next = next, select = select,
    pcall = pcall, xpcall = xpcall, error = error, assert = assert,
    print = print, warn = warn, unpack = unpack or table.unpack,
    setmetatable = setmetatable, getmetatable = getmetatable,
    rawget = rawget, rawset = rawset, rawequal = rawequal,
    loadstring = loadstring, load = load, setfenv = setfenv, getfenv = getfenv,
    tick = tick, time = time, wait = wait, task = task, spawn = spawn, delay = delay,
    game = game, workspace = workspace, Instance = Instance, Vector3 = Vector3,
    CFrame = CFrame, Color3 = Color3, UDim2 = UDim2, Enum = Enum,
    require = require, getgenv = getgenv,
  }

  local sandbox = {}

  local mt = {
    __index = function(_, key)
      if key == "_M" then return state end
      if key == "__HashLab" then return true end
      return allowed[key]
    end,
    __newindex = function(target, key, value)
      rawset(target, key, value)
    end,
    __metatable = "HashLab.Protected.v1",
  }

  return setmetatable(sandbox, mt)
end
