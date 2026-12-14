import { useMemo, useState } from "react";
import { ArrowDownRight, Fingerprint, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import { chunkDigest, sha256Hex } from "../lib/hash";
import { CopyButton } from "./ui";

const presets = ["Xin chào, HashLab!", "mật khẩu", "một dấu cách", "blockchain"];

export default function HashLab() {
  const [text, setText] = useState("Xin chào, HashLab!");
  const digest = useMemo(() => sha256Hex(text), [text]);
  const groups = chunkDigest(digest, 8);
  const byteLength = useMemo(() => new TextEncoder().encode(text).length, [text]);

  return (
    <div
      id="lab"
      className="animate-rise delay-2 relative overflow-hidden rounded-[26px] border border-white/10 bg-forest text-cream shadow-[0_30px_80px_-24px_rgba(9,37,24,0.65)]"
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-lime/15 blur-3xl" />
      <div className="dot-grid-light pointer-events-none absolute inset-0 opacity-[0.18] [mask-image:linear-gradient(to_bottom,black,transparent_55%)]" />
      <div className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-lime/70 to-transparent" />

      <div className="relative p-5 sm:p-7">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-lime/25 bg-lime/10 text-lime">
              <Fingerprint size={20} />
            </span>
            <div>
              <p className="mono-label text-lime/70">sha—256 / fingerprint lab</p>
              <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-white">
                Dấu vân tay dữ liệu
              </h2>
            </div>
          </div>
          <span className="mono-label inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-white/65">
            <span className="status-dot h-1.5 w-1.5 rounded-full bg-lime" />
            local
          </span>
        </div>

        <div className="rounded-2xl border border-white/10 bg-forest-deep/75 p-3 shadow-inner sm:p-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <label htmlFor="hash-input" className="mono-label text-white/50">
              Đầu vào / bất kỳ văn bản
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-white/35">
                {text.length} ký tự · {byteLength} byte
              </span>
              <button
                type="button"
                onClick={() => setText("")}
                className="rounded-md p-1 text-white/35 transition-colors hover:bg-white/10 hover:text-white/80"
                aria-label="Xoá nội dung"
              >
                <RotateCcw size={12} />
              </button>
            </div>
          </div>
          <textarea
            id="hash-input"
            value={text}
            onChange={(event) => setText(event.target.value.slice(0, 800))}
            spellCheck={false}
            rows={3}
            placeholder="Nhập một đoạn văn bản, mật khẩu, hay bất kỳ dữ liệu nào..."
            className="w-full resize-none bg-transparent font-mono text-[13px] leading-6 text-lime outline-none placeholder:text-white/25 sm:text-sm"
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-3">
            <span className="mono-label mr-1 text-white/30">Thử</span>
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setText(preset)}
                className="rounded-full border border-white/[0.09] px-2.5 py-1 font-mono text-[10px] text-white/55 transition-colors hover:border-lime/40 hover:text-lime"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-lime/15 bg-[#071a11]/80 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="mono-label text-lime/65">Kết quả · 256 bit</span>
            <CopyButton value={digest} dark compact label="Chép hash" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 font-mono text-[12px] tracking-[0.015em] text-white/85 sm:grid-cols-4 sm:text-[12.5px]">
            {groups.map((group, index) => (
              <span key={`${group}-${index}`} className="break-all">
                <span className="mr-1.5 text-[9px] text-lime/35">{index * 8}</span>
                {group}
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-3 text-[11px] text-white/38">
            <ShieldCheck size={13} className="shrink-0 text-lime/60" />
            <span>64 ký tự hex · đầu ra cố định · không gửi dữ liệu lên server</span>
          </div>
        </div>

        <a
          href="#avalanche"
          className="group mt-4 flex items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 transition-colors hover:border-lime/30 hover:bg-lime/[0.05]"
        >
          <div className="flex items-center gap-2.5">
            <Sparkles size={15} className="shrink-0 text-lime" />
            <div>
              <p className="text-[12px] font-medium text-white/85">Chỉ đổi 1 dấu cách?</p>
              <p className="mt-0.5 font-mono text-[9.5px] text-white/35">
                Xem hiệu ứng tuyết lở
              </p>
            </div>
          </div>
          <ArrowDownRight
            size={16}
            className="text-white/40 transition-transform group-hover:translate-x-0.5 group-hover:translate-y-0.5 group-hover:text-lime"
          />
        </a>
      </div>
    </div>
  );
}
