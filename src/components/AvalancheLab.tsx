import { useMemo, useState } from "react";
import { ArrowLeftRight, Info, Sparkles } from "lucide-react";
import { chunkDigest, sha256Hex } from "../lib/hash";
import { SectionLabel } from "./ui";

const presets = [
  { label: "Thêm dấu cách", a: "hashlab", b: "hashlab " },
  { label: "Hoa / thường", a: "mật khẩu", b: "Mật khẩu" },
  { label: "Xin chào", a: "xin chào", b: "Xin chào" },
];

export default function AvalancheLab() {
  const [valueA, setValueA] = useState("hashlab");
  const [valueB, setValueB] = useState("hashlab ");

  const hashA = useMemo(() => sha256Hex(valueA), [valueA]);
  const hashB = useMemo(() => sha256Hex(valueB), [valueB]);
  const cells = useMemo(
    () =>
      Array.from(hashA).map((char, index) => ({
        a: char,
        b: hashB[index],
        changed: char !== hashB[index],
      })),
    [hashA, hashB],
  );
  const changed = cells.filter((cell) => cell.changed).length;
  const percent = Math.round((changed / 64) * 100);

  return (
    <section id="avalanche" className="py-10 sm:py-14 lg:py-16">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="relative overflow-hidden rounded-[28px] bg-forest px-5 py-8 text-cream sm:px-8 sm:py-10 lg:px-11 lg:py-12">
          <div className="pointer-events-none absolute -left-16 -top-16 h-72 w-72 rounded-full bg-lime/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 right-0 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(233,106,76,0.14),transparent_70%)]" />
          <div className="dot-grid-light pointer-events-none absolute inset-0 opacity-[0.12] [mask-image:linear-gradient(to_bottom,black,transparent)]" />

          <div className="relative">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
              <div>
                <SectionLabel index="04" dark>
                  Hiệu ứng tuyết lở / live
                </SectionLabel>
                <h2 className="mt-4 max-w-[650px] text-[clamp(1.95rem,4vw,3.4rem)] font-extrabold leading-[1.06] tracking-[-0.05em] text-white">
                  Đổi một bit.
                  <br />
                  Đổi <span className="text-lime">gần như tất cả.</span>
                </h2>
              </div>
              <div className="hidden items-center gap-2 self-start rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 mono-label text-white/45 sm:self-end">
                <Sparkles size={12} className="text-lime" />
                so sánh trực tiếp
              </div>
            </div>

            <div className="mt-8 grid gap-4 lg:grid-cols-[1.18fr_0.82fr]">
              <div className="space-y-3">
                {[
                  { id: "A", value: valueA, set: setValueA, hash: hashA, tone: "lime" },
                  { id: "B", value: valueB, set: setValueB, hash: hashB, tone: "coral" },
                ].map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:p-5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-md font-mono text-[10px] font-semibold ${
                            item.tone === "lime"
                              ? "bg-lime text-forest"
                              : "bg-coral/85 text-white"
                          }`}
                        >
                          {item.id}
                        </span>
                        <span className="mono-label text-white/45">đầu vào {item.id}</span>
                      </span>
                      <span className="font-mono text-[9px] text-white/30">
                        {new TextEncoder().encode(item.value).length} byte
                      </span>
                    </div>
                    <input
                      aria-label={`Đầu vào ${item.id}`}
                      value={item.value}
                      onChange={(event) => item.set(event.target.value.slice(0, 200))}
                      spellCheck={false}
                      className="mt-3 w-full rounded-lg border border-white/10 bg-forest-deep/80 px-3.5 py-3 font-mono text-[13px] text-white outline-none transition-colors placeholder:text-white/25 focus:border-lime/55"
                      placeholder="Nhập dữ liệu..."
                    />
                    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10.5px] leading-5 text-white/50">
                      {chunkDigest(item.hash, 4).map((group, index) => (
                        <span
                          key={`${item.id}-${index}`}
                          className={
                            cells[index * 4]?.changed
                              ? "text-[#ffc2b4]"
                              : item.tone === "lime"
                                ? "text-lime/55"
                                : "text-white/45"
                          }
                        >
                          {group}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mono-label mr-1 text-white/35">Cặp mẫu</span>
                  {presets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setValueA(preset.a);
                        setValueB(preset.b);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1.5 text-[10.5px] text-white/55 transition-colors hover:border-lime/40 hover:text-lime"
                    >
                      <ArrowLeftRight size={10} />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-lime/20 bg-forest-deep/75 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="mono-label text-white/45">khác biệt / 64 ký tự</span>
                  <span className="mono-label rounded-full border border-lime/20 bg-lime/10 px-2 py-1 text-lime">
                    live
                  </span>
                </div>

                <div className="mt-5 flex items-end gap-2">
                  <span className="text-[54px] font-extrabold leading-none tracking-[-0.07em] text-white">
                    {changed}
                  </span>
                  <span className="mb-1.5 font-mono text-[12px] text-white/35">/ 64</span>
                  <span className="mb-1.5 ml-auto rounded-md bg-white/[0.06] px-2 py-1 font-mono text-[10px] text-white/55">
                    {percent}%
                  </span>
                </div>

                <div className="mt-5 grid gap-[3px]" style={{ gridTemplateColumns: "repeat(16, minmax(0, 1fr))" }}>
                  {cells.map((cell, index) => (
                    <div
                      key={index}
                      title={`${cell.a} → ${cell.b}`}
                      className={`flex h-7 items-center justify-center rounded-[3px] border font-mono text-[9px] transition-colors duration-300 sm:h-8 sm:text-[10px] ${
                        cell.changed
                          ? "border-coral/20 bg-coral/[0.18] text-[#ffc3b5]"
                          : "border-white/[0.05] bg-white/[0.035] text-white/25"
                      }`}
                    >
                      {cell.b}
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                  <div className="flex items-center gap-3 font-mono text-[9px] text-white/40">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-[2px] border border-white/10 bg-white/[0.06]" />
                      giữ nguyên
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-[2px] border border-coral/20 bg-coral/25" />
                      thay đổi
                    </span>
                  </div>
                  <span className="font-mono text-[9px] text-lime/70">sha—256</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-[11.5px] leading-5 text-white/45">
              <Info size={14} className="mt-0.5 shrink-0 text-lime/70" />
              <p>
                Một hàm băm tốt nên đổi khoảng <span className="text-white/75">50% số bit</span>{" "}
                đầu ra khi một bit đầu vào thay đổi. SHA-256 phân tán khác biệt rất nhanh qua 64
                vòng nén.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
