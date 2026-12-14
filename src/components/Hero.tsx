import { ArrowRight, Download, FileCheck2, LockKeyhole, ShieldCheck, Zap } from "lucide-react";
import HashLab from "./HashLab";

const facts = [
  { value: "256", label: "bit đầu ra", note: "luôn cố định" },
  { value: "64", label: "ký tự hex", note: "dấu vân tay" },
  { value: "2²⁵⁶", label: "không gian kết quả", note: "≈ 1,15 × 10⁷⁷" },
  { value: "1", label: "chiều", note: "không thể đảo" },
];

export default function Hero() {
  return (
    <section id="top" className="relative overflow-hidden pb-10 pt-9 sm:pt-14 lg:pb-14 lg:pt-16">
      <div className="dot-grid pointer-events-none absolute -left-12 top-10 h-[420px] w-[420px] opacity-35 [mask-image:radial-gradient(closest-side,black,transparent)]" />
      <div className="pointer-events-none absolute right-[-10%] top-[-18%] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(201,244,91,0.42),rgba(201,244,91,0.04)_58%,transparent_72%)] blur-2xl" />
      <div className="pointer-events-none absolute left-[40%] top-[56%] h-44 w-44 rounded-full bg-[radial-gradient(circle,rgba(233,106,76,0.14),transparent_68%)]" />

      <div className="relative mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="grid items-center gap-11 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 xl:gap-16">
          <div>
            <div className="animate-rise inline-flex items-center gap-2.5 rounded-full border border-line bg-cream/80 py-1.5 pl-2 pr-3.5 backdrop-blur-sm">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-forest text-lime">
                <ShieldCheck size={11} strokeWidth={2.6} />
              </span>
              <span className="mono-label text-forest">SHA-256 · security field guide</span>
              <span className="h-3 w-px bg-line" />
              <span className="mono-label text-moss">2026</span>
            </div>

            <h1 className="animate-rise delay-1 mt-6 text-[clamp(2.4rem,5.35vw,4.65rem)] font-extrabold leading-[1.01] tracking-[-0.065em] text-forest">
              Mọi dữ liệu.
              <br />
              <span>
                Một{" "}
                <span className="relative inline-block whitespace-nowrap">
                  <span className="absolute inset-x-[-0.02em] bottom-[0.07em] h-[0.23em] -rotate-[1.2deg] rounded-[2px] bg-lime" />
                  <span className="relative">dấu vân tay.</span>
                </span>
              </span>
            </h1>

            <p className="animate-rise delay-2 mt-6 max-w-[510px] text-[15px] leading-[1.75] text-moss sm:text-base">
              SHA-256 nhận bất kỳ đầu vào nào và nén thành một chuỗi{" "}
              <strong className="font-semibold text-ink">64 ký tự</strong>. Cùng dữ liệu luôn cho
              cùng kết quả — nhưng gần như không thể đi ngược từ dấu vân tay về dữ liệu gốc.
            </p>

            <div className="animate-rise delay-3 mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#overview"
                className="group inline-flex items-center gap-2.5 rounded-full bg-forest px-5 py-3 text-[13px] font-semibold text-cream shadow-[0_10px_26px_-12px_rgba(12,42,28,0.65)] transition-all hover:-translate-y-0.5 hover:bg-forest-deep"
              >
                Bắt đầu khám phá
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
              </a>
              <a
                href="#integrity"
                className="inline-flex items-center gap-2 rounded-full border border-line bg-cream/70 px-4.5 py-3 text-[13px] font-semibold text-forest transition-colors hover:border-forest/30 hover:bg-cream"
              >
                <FileCheck2 size={15} />
                Kiểm tra tệp tin
              </a>
              <a
                href="#deploy"
                className="inline-flex items-center gap-1.5 py-3 text-[12.5px] font-semibold text-forest underline decoration-lime decoration-2 underline-offset-4 transition-colors hover:decoration-forest"
              >
                <Download size={13} />
                Tải kit Render + Lua
              </a>
              <span className="mono-label inline-flex items-center gap-1.5 text-moss/80">
                <LockKeyhole size={11} />
                no uploads
              </span>
            </div>

            <div className="animate-rise delay-3 mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-moss">
              <span className="inline-flex items-center gap-1.5">
                <Zap size={12} className="text-forest" />
                Kết quả tức thì
              </span>
              <span className="h-3 w-px bg-line" />
              <span>Không lưu lịch sử</span>
              <span className="h-3 w-px bg-line" />
              <span className="font-mono">FIPS 180-4</span>
            </div>
          </div>

          <div className="lg:pl-2">
            <HashLab />
          </div>
        </div>

        <div className="mt-12 grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-cream/55 backdrop-blur-sm sm:mt-16 lg:grid-cols-4">
          {facts.map((fact, index) => (
            <div
              key={fact.label}
              className={`px-4 py-4 sm:px-6 sm:py-5 ${
                index % 2 === 1 ? "border-l border-line" : ""
              } ${index > 1 ? "border-t border-line lg:border-t-0" : ""} ${
                index > 0 ? "lg:border-l lg:border-line" : ""
              }`}
            >
              <div className="flex items-baseline gap-2">
                <span className="text-[26px] font-bold leading-none tracking-[-0.06em] text-forest">
                  {fact.value}
                </span>
                <span className="mono-label text-moss">{fact.label}</span>
              </div>
              <p className="mt-1.5 font-mono text-[10px] text-moss/70">{fact.note}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
