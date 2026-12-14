import { useMemo, useState } from "react";
import { Circle, Download, FileCode2, KeyRound, LockKeyhole, Terminal } from "lucide-react";
import { snippets } from "../lib/snippets";
import { CopyButton, SectionLabel } from "./ui";
import { cn } from "../utils/cn";

const tabIcons = [FileCode2, Terminal, LockKeyhole];

export default function CodeLibrary() {
  const [activeId, setActiveId] = useState("loader");
  const active = snippets.find((snippet) => snippet.id === activeId) ?? snippets[0];
  const lines = useMemo(() => active.code.split("\n"), [active]);

  const download = () => {
    const blob = new Blob([active.code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = active.filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section id="code" className="border-t border-line/80 py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <SectionLabel index="10">Reference / mã tham khảo</SectionLabel>
            <h2 className="mt-5 text-[clamp(2rem,4vw,3.35rem)] font-extrabold leading-[1.06] tracking-[-0.055em] text-forest">
              Đọc kiến trúc.
              <br />
              Không sao chép bí mật.
            </h2>
          </div>
          <div className="max-w-[370px] sm:pb-1">
            <p className="text-[13px] leading-[1.75] text-moss">
              Ba mảnh ghép của một luồng xác thực có kiểm soát: loader mỏng, server ký chunk và môi
              trường client cô lập.
            </p>
            <p className="mono-label mt-3 flex items-center gap-1.5 text-moss/60">
              <LockKeyhole size={11} />
              không commit secret thật
            </p>
          </div>
        </div>

        <div className="mt-8 grid gap-3 lg:grid-cols-[280px_1fr]">
          <div className="space-y-2">
            <div
              className="flex gap-1.5 overflow-x-auto rounded-xl border border-line bg-cream p-1.5 no-scrollbar lg:flex-col lg:overflow-visible"
              role="tablist"
              aria-label="Chọn tệp mã nguồn"
            >
              {snippets.map((snippet, index) => {
                const Icon = tabIcons[index];
                const selected = snippet.id === activeId;
                return (
                  <button
                    key={snippet.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveId(snippet.id)}
                    className={cn(
                      "flex min-w-[150px] items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors lg:min-w-0",
                      selected
                        ? "bg-forest text-cream shadow-sm"
                        : "text-moss hover:bg-paper hover:text-forest",
                    )}
                  >
                    <Icon
                      size={15}
                      className={selected ? "text-lime" : "text-moss/70"}
                      strokeWidth={1.9}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] font-semibold">
                        {snippet.name}
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 block truncate font-mono text-[8px]",
                          selected ? "text-white/40" : "text-moss/50",
                        )}
                      >
                        {snippet.language}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "h-1.5 w-1.5 shrink-0 rounded-full",
                        selected ? "bg-lime" : "bg-line",
                      )}
                    />
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-line bg-cream p-4">
              <div className="flex items-center gap-2">
                <span className="mono-label rounded-full border border-forest/15 bg-[#e6efd1] px-2 py-1 text-forest">
                  {active.level}
                </span>
                <span className="font-mono text-[9px] text-moss/50">{lines.length} dòng</span>
              </div>
              <p className="mt-3 text-[11.5px] leading-[1.7] text-moss">{active.description}</p>
              <div className="mt-3 h-px bg-line" />
              <div className="mt-3 flex items-start gap-2">
                <KeyRound size={12} className="mt-0.5 shrink-0 text-coral" />
                <p className="text-[10px] leading-[1.6] text-moss/70">
                  Snippet rút gọn để minh hoạ. Thay key, endpoint và secret bằng cấu hình riêng của
                  bạn.
                </p>
              </div>
            </div>

            <div className="hidden rounded-xl border border-line bg-[#e9e5d6] px-4 py-3 lg:block">
              <p className="mono-label text-moss/65">nguyên tắc</p>
              <p className="mt-2 text-[11px] leading-[1.65] text-forest/75">
                Nếu không thể giữ logic khỏi client, hãy giữ{" "}
                <strong className="font-semibold">quyết định</strong> khỏi client.
              </p>
            </div>
          </div>

          <div className="min-w-0 overflow-hidden rounded-[20px] border border-forest/30 bg-forest-deep shadow-[0_22px_55px_-38px_rgba(7,27,18,0.9)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <Circle size={6} className="fill-coral text-coral" />
                  <Circle size={6} className="fill-[#d5c85c] text-[#d5c85c]" />
                  <Circle size={6} className="fill-lime text-lime" />
                </div>
                <span className="h-4 w-px bg-white/10" />
                <span className="font-mono text-[10px] text-white/60">{active.filename}</span>
                <span className="hidden rounded-full border border-white/10 px-2 py-0.5 font-mono text-[8px] text-white/30 sm:block">
                  {active.language}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={download}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1.5 text-[10px] text-white/65 transition-colors hover:border-lime/40 hover:text-lime"
                >
                  <Download size={11} />
                  Tải
                </button>
                <CopyButton value={active.code} dark compact label="Chép mã" />
              </div>
            </div>

            <div className="max-h-[510px] overflow-auto px-2 py-3 sm:px-3">
              <pre className="min-w-full font-mono text-[10.5px] leading-[1.85] sm:text-[11px]">
                {lines.map((line, index) => {
                  const trimmed = line.trim();
                  const isComment = trimmed.startsWith("--") || trimmed.startsWith("//");
                  return (
                    <div
                      key={index}
                      className="group flex rounded px-1.5 hover:bg-white/[0.035]"
                    >
                      <span className="w-7 shrink-0 select-none pr-3 text-right text-[9px] text-white/20 sm:w-8">
                        {index + 1}
                      </span>
                      <code
                        className={cn(
                          "block whitespace-pre",
                          isComment ? "text-[#789d88]" : "text-[#d5e6da]",
                        )}
                      >
                        {line || " "}
                      </code>
                    </div>
                  );
                })}
              </pre>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-4 py-2.5">
              <span className="font-mono text-[8.5px] text-white/25">
                UTF-8 · LF · educational reference
              </span>
              <span className="font-mono text-[8.5px] text-lime/40">
                SHA-256 / {active.level.toLowerCase()}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
