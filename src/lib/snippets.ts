export type Snippet = {
  id: string;
  name: string;
  language: string;
  description: string;
  filename: string;
  level: string;
  code: string;
};

const loader = `-- loader.lua · "vỏ" phía client, không chứa logic chính
local API_URL  = "https://your-api.onrender.com"
local USER_KEY = "VIP-ROBLOX-2026"
local CLIENT_VERIFY_SALT = "thay-bang-cau-hinh-cua-ban"

local request = (syn and syn.request) or http_request or request
local HttpService = game:GetService("HttpService")
local nonce = tostring(os.time()) .. "_" .. tostring(math.random(100000, 999999))
local protectedEnv = createProtectedEnv() -- xem protected-env.lua

-- Sha256_hex() là module Lua đã kiểm thử được nhúng trong loader.
-- Production nên nâng cấp sang xác minh chữ ký RSA / ECDSA.

-- 0. LIVEKEEP: local check phối hợp xác minh với server
local keep = request({
  Url = API_URL .. "/livekeep",
  Method = "POST",
  Headers = { ["Content-Type"] = "application/json" },
  Body = HttpService:JSONEncode({ key = USER_KEY, nonce = nonce })
})

assert(keep and keep.StatusCode == 200, "Server không sẵn sàng")
local keepSig, keeperCode = string.match(keep.Body, "^(%x+):::(.*)$")
assert(keepSig and keeperCode, "Phản hồi livekeep sai định dạng")

local expectedKeep = sha256_hex(keeperCode .. "|" .. nonce .. "|" .. CLIENT_VERIFY_SALT)
assert(keepSig == expectedKeep, "Chữ ký livekeep không hợp lệ")

local keeper, keeperErr = loadstring(keeperCode)
assert(keeper, keeperErr)
keeper(protectedEnv)

-- 1. Khởi tạo phiên và nhận SHA động đầu tiên
local init = request({
  Url = API_URL .. "/init",
  Method = "POST",
  Headers = { ["Content-Type"] = "application/json" },
  Body = HttpService:JSONEncode({ key = USER_KEY, clientSeed = nonce })
})

assert(init and init.StatusCode == 200, "Xác thực thất bại")
local dynamicSha = HttpService:JSONDecode(init.Body).dynamicSha

-- 2. Tải từng chặng; mỗi chặng chỉ chạy trong env riêng
while dynamicSha do
  local res = request({
    Url = API_URL .. "/stream",
    Method = "POST",
    Headers = { ["Content-Type"] = "application/json" },
    Body = HttpService:JSONEncode({ currentSha = dynamicSha })
  })

  if not res or res.StatusCode ~= 200 then break end

  local data = HttpService:JSONDecode(res.Body)
  local expected = sha256_hex(data.chunk .. "|" .. data.percent .. "|" .. CLIENT_VERIFY_SALT)
  if data.sig ~= expected then warn("Chunk bị sửa đổi") break end

  local fn, err = loadstring(data.chunk)
  if not fn then warn(err) break end

  setfenv(fn, protectedEnv)
  local ok, runErr = pcall(fn)
  data.chunk = nil -- xoá dấu vết sau mỗi chặng
  fn = nil

  if not ok then warn(runErr) break end
  dynamicSha = data.nextSha
  if data.done then break end
end`;

const server = `// server.js · Express + SHA-256, chạy trên Render
const express = require("express");
const crypto = require("crypto");
const app = express();
app.use(express.json());

const SECRET = process.env.SECRET_SALT; // không bao giờ gửi xuống client
const VALID_KEYS = new Set(["VIP-ROBLOX-2026", "TEST-KEY-123"]);
const STEPS = [6, 14, 28, 36, 69, 70, 100];
const sessions = new Map();

const sha256 = (value) =>
  crypto.createHash("sha256").update(value, "utf8").digest("hex");

app.post("/livekeep", (req, res) => {
  const { key, nonce } = req.body || {};
  if (!VALID_KEYS.has(key)) return res.status(401).send("Key không hợp lệ");

  const keeper = "return function(env) env._ready = true end";
  const sig = sha256(keeper + "|" + nonce + "|" + SECRET);
  res.type("text/plain").send(sig + ":::" + keeper);
});

app.post("/init", (req, res) => {
  const { key, clientSeed } = req.body || {};
  if (!VALID_KEYS.has(key)) return res.status(401).json({ error: "Key không hợp lệ" });

  const sha = sha256(key + "|" + clientSeed + "|" + Date.now() + "|" + SECRET);
  sessions.set(sha, { step: 0, key, expiresAt: Date.now() + 30000 });
  res.json({ dynamicSha: sha, percent: 0 });
});

// Chunk thật nên được tách nhỏ và lưu phía server.
const getChunk = (index) => [
  "return function(env) env._step = 1 end",
  "return function(env) env._step = env._step + 1 end",
][index] || "return true";

app.post("/stream", (req, res) => {
  const session = sessions.get(req.body?.currentSha);
  if (!session || Date.now() > session.expiresAt) {
    return res.status(403).json({ error: "Phiên hết hạn hoặc SHA không hợp lệ" });
  }

  const index = session.step;
  const percent = STEPS[index];
  const chunk = getChunk(index); // real code + dead code siêu nhẹ
  const sig = sha256(chunk + "|" + percent + "|" + SECRET);
  sessions.delete(req.body.currentSha); // chống replay

  let nextSha = null;
  if (index + 1 < STEPS.length) {
    nextSha = sha256(req.body.currentSha + "|" + percent + "|" + SECRET);
    sessions.set(nextSha, { ...session, step: index + 1, expiresAt: Date.now() + 30000 });
  }

  res.json({ percent, chunk, sig, nextSha, done: index === STEPS.length - 1 });
});

app.listen(process.env.PORT || 3000);`;

const env = `-- protected-env.lua · cô lập trạng thái giữa các chunk
local function createProtectedEnv()
  local memory = {}

  memory._wipe = function()
    for key in pairs(memory) do memory[key] = nil end
    collectgarbage("collect")
  end

  local mt = {
    __index = function(_, key)
      if key == "_M" then return memory end
      return getfenv(0)[key]
    end,

    __newindex = function(_, key)
      error("[Security] Không thể ghi vào env: " .. tostring(key))
    end,

    __metatable = "Locked_Env_Metatable"
  }

  return setmetatable({}, mt)
end

local protectedEnv = createProtectedEnv()

-- Kiểm tra toàn vẹn env trước khi chạy bất kỳ chunk nào
assert(
  getmetatable(protectedEnv) == "Locked_Env_Metatable",
  "Phát hiện can thiệp metatable"
)

-- Mỗi chunk nhận cùng một vùng nhớ ẩn _M
local function runChunk(code)
  local fn, err = loadstring(code)
  if not fn then return false, err end
  setfenv(fn, protectedEnv)
  return pcall(fn)
end`;

export const snippets: Snippet[] = [
  {
    id: "loader",
    name: "Loader Lua",
    language: "Lua / Luau",
    description:
      "Client chỉ giữ nhiệm vụ xác thực, nhận chunk và chạy trong môi trường cô lập. Bí mật thật nằm ở server.",
    filename: "loader.lua",
    level: "Client",
    code: loader,
  },
  {
    id: "server",
    name: "Server API",
    language: "Node.js / Express",
    description:
      "Chuỗi SHA-256 cuốn chiếu, phiên 30 giây và nonce dùng một lần giúp mỗi chặng chỉ có thể đi tiếp đúng thứ tự.",
    filename: "server.js",
    level: "Backend",
    code: server,
  },
  {
    id: "env",
    name: "Protected env",
    language: "Lua / Luau",
    description:
      "Metatable giữ trạng thái ẩn, khoá getmetatable và buộc các mảnh code phụ thuộc vào đúng thứ tự thực thi.",
    filename: "protected-env.lua",
    level: "Sandbox",
    code: env,
  },
];

export const integritySample = {
  name: "hashlab-sample.txt",
  content: "HashLab · toàn vẹn dữ liệu bắt đầu từ một dấu vân tay.",
};
