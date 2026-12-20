# Changelog v1.4.1 — Fix Mate Cat / TweenInfo nil + Silent Obf

## Lỗi: `attempt to index nil with 'new'` tại hashlab/chunk1:147

**Nguyên nhân:**
- `protected_env.lua` thiếu `TweenInfo` (và Vector2, Rect...)
- Payload Mate Cat dùng `TweenInfo.new(...)` tại Tw.Topos dòng 146 → nil.new → crash lặp

**Fix:**
- protected_env.lua v1.4.1: whitelist TweenInfo, Vector2, UDim, ColorSequence, NumberSequence, NumberRange, Rect, Region3, Ray, Random, DateTime, BrickColor + Notify helper

## Print → Notify
- Obfuscator v4 Silent: bỏ hoàn toàn print trong dead code
- Expose Notify/ HashLabNotify trong env:
```lua
Notify("Mate Cat Hub", "đã load xong", 2)
game:GetService("StarterGui"):SetCore("SendNotification",{Title="HashLab notify",Text="Abc...",Duration=1})
```
