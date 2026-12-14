--[[ =====================================================================
  payloads/example.lua — payload mẫu được chia thành 7 chặng.

  QUY TẮC QUAN TRỌNG:
  - Mỗi đoạn `--@@CHUNK <phần trăm>` phải là một khối Lua HOÀN CHỈNH,
    có thể chạy độc lập về mặt cú pháp.
  - Các đoạn dùng chung bảng ẩn `_M` (protected env) để giữ trạng thái.
  - Dùng `HL` cho dữ liệu key / file / session (không log key production).
  - Không đặt secret thật hay admin key trong payload.

  Nếu file không có marker, server sẽ chia đều theo số dòng và có thể
  cắt giữa một khối lệnh. Hãy luôn dùng marker cho payload thật.
===================================================================== ]]

--@@CHUNK 6
-- Chặng 1: khởi tạo trạng thái dùng chung.
if not _M.state then
  _M.state = {
    startedAt = os.time(),
    stages = {},
    calls = 0,
  }
end
_M.state.stages[#_M.state.stages + 1] = "init"
print("[HashLab] 6% · Phiên đã xác thực, khởi tạo trạng thái.")

--@@CHUNK 14
-- Chặng 2: đọc cấu hình đã được bootstrap đưa vào env.HL.
_M.state.file = HL.file
_M.state.session = HL.session
_M.state.device = HL.hwid
print("[HashLab] 14% · Payload: " .. tostring(HL.file))

--@@CHUNK 28
-- Chặng 3: ví dụ hàm nội bộ. Nếu cần API Roblox, thêm vào allowlist
-- trong protected_env.lua trước khi dùng.
function _M.state.fingerprint(value)
  return HL.hash(tostring(value))
end
_M.state.stages[#_M.state.stages + 1] = "helpers"
print("[HashLab] 28% · Đã nạp helper.")

--@@CHUNK 36
-- Chặng 4: kiểm tra tính hợp lệ cơ bản.
assert(type(HL.hwid) == "string" and #HL.hwid > 0, "Thiếu HWID")
assert(type(_M.state.fingerprint) == "function", "Helper chưa được nạp")
-- Không khai báo `local` ở cấp cao nhất: biến local không sống xuyên chunk.
-- Dùng _M.state (bảng ẩn dùng chung) hoặc biến toàn cục trong env.
_M.state.sample = _M.state.fingerprint("hashlab-demo")
print("[HashLab] 36% · Fingerprint demo: " .. _M.state.sample:sub(1, 16) .. "…")

--@@CHUNK 69
-- Chặng 5: định nghĩa tính năng chính, chưa kích hoạt.
function _M.state.runFeature()
  _M.state.calls = _M.state.calls + 1
  local message = {
    "Bản quyền hợp lệ — chào mừng bạn!",
    string.format("Thiết bị đã đăng ký, phiên %s…", tostring(HL.session):sub(1, 8)),
    string.format("Đã gọi tính năng %d lần.", _M.state.calls),
  }
  for _, line in ipairs(message) do
    print("[HashLab] " .. line)
  end
  return true
end
_M.state.stages[#_M.state.stages + 1] = "feature"
print("[HashLab] 69% · Tính năng đã sẵn sàng.")

--@@CHUNK 70
-- Chặng 6: lớp giao diện / hook vào game hoặc ứng dụng của bạn.
-- Ví dụ Roblox:
--   local player = game:GetService("Players").LocalPlayer
--   local humanoid = player.Character and player.Character:FindFirstChild("Humanoid")
if HL.ui == nil then
  HL.ui = "console"
end
print("[HashLab] 70% · UI mode: " .. tostring(HL.ui))

--@@CHUNK 100
-- Chặng 7: kích hoạt và dọn trạng thái nhạy cảm.
_M.state.runFeature()
_M.state.finishedAt = os.time()
_M.state.stages[#_M.state.stages + 1] = "activated"

-- Không giữ key trong bảng trạng thái sau khi đã xác thực.
HL.key = nil

print("[HashLab] 100% · Hoàn tất. Các chặng: " .. table.concat(_M.state.stages, " → "))
