import { useMemo, useState } from "react";
import { ArrowRight, Check, Circle, ShieldCheck } from "lucide-react";
import { SectionLabel } from "./ui";
import { cn } from "../utils/cn";

const items = [
  {
    id: "server",
    title: "Logic quan trọng chạy trên server",
    note: "Client không giữ secret hay thuật toán cốt lõi.",
  },
  {
    id: "signature",
    title: "Key được xác thực bằng chữ ký",
    note: "RSA / ECDSA hoặc xác thực online có kiểm soát.",
  },
  {
    id: "replay",
    title: "Có nonce + timestamp chống replay",
    note: "Mỗi request chỉ dùng được một lần trong thời gian ngắn.",
  },
  {
    id: "tls",
    title: "TLS bắt buộc và kiểm tra chứng chỉ",
    note: "Cân nhắc SSL pinning cho client quan trọng.",
  },
  {
    id: "client",
    title: "Client được làm rối và chia nhỏ",
    note: "Obfuscation + chunk streaming + protected env.",
  },
  {
    id: "revoke",
    title: "Có thể thu hồi key và giới hạn thiết bị",
    note: "Theo dõi HWID, phiên đăng nhập và trạng thái key.",
  },
];

const initial = new Set(["server", "signature", "tls"]);

export default function ReadinessChecklist() {
  const [checked, setChecked] = useState<Set<string>>(new Set(initial));

  const score = checked.size;
  const percent = (score / items.length) * 100;
  const state = useMemo(() => {
    if (score <= 2)
      return { label: "Còn mỏng", color: "text-[#ffc1b4]", dot: "bg-coral", copy: "Ưu tiên chuyển quyết định quan trọng lên server và thêm xác thực gói tin." };
    if (score <= 4)
      return { label: "Đang hình thành", color: "text-lime", dot: "bg-[#e0cd62]", copy: "Nền tảng đã có. Hãy bịt thêm các lỗ hổng transport và client." };
    return { label: "Nhiều lớp bảo vệ", color: "text-lime", dot: "bg-lime", copy: "Đây là mô hình defense-in-depth hợp lý — vẫn cần kiểm thử và giám sát." };
  }, [score]);

  const toggle = (id: string) => {
    setChecked((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section id="checklist" className="pb-14 pt-4 sm:pb-20">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="relative overflow-hidden rounded-[30px] bg-forest p-5 text-cream sm:p-8 lg:p-11">
          <div className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-lime/15 blur-3xl" />
          <div className="dot-grid-light pointer-events-none absolute inset-0 opacity-[0.12] [mask-image:radial-gradient(circle_at_85%_20%,black,transparent_60%)]" />

          <div className="relative grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
            <div className="flex flex-col justify-between">
              <div>
                <SectionLabel index="13" dark>
                  Release readiness
                </SectionLabel>
                <h2 className="mt-5 max-w-[480px] text-[clamp(2rem,4vw,3rem)] font-extrabold leading-[1.07] tracking-[-0.055em] text-white">
                  Đủ lớp trước khi
                  <br />
                  <span className="text-lime">phát hành?</span>
                </h2>
                <p className="mt-4 max-w-[420px] text-[12.5px] leading-[1.8] text-white/50">
                  Chọn những biện pháp bạn đã triển khai. Đây không phải điểm bảo mật tuyệt đối,
                  nhưng là cách nhanh để nhìn ra khoảng trống.
                </p>
              </div>

              <div className="mt-8 flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div
                  className="relative flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full"
                  style={{
                    background: `conic-gradient(#c9f45b ${percent * 3.6}deg, rgba(255,255,255,0.09) 0deg)`,
                  }}
                >
                  <span className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-forest text-[18px] font-bold text-white">
                    {score}
                    <span className="ml-0.5 font-mono text-[9px] font-normal text-white/35">
                      /6
                    </span>
                  </span>
                </div>
                <div>
                  <p className={cn("mono-label flex items-center gap-1.5", state.color)}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", state.dot)} />
                    {state.label}
                  </p>
                  <p className="mt-1.5 max-w-[240px] text-[10.5px] leading-4 text-white/40">
                    {state.copy}
                  </p>
                </div>
              </div>

              <a
                href="#code"
                className="group mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-lime px-4 py-2.5 text-[11px] font-semibold text-forest transition-colors hover:bg-lime-strong"
              >
                Xem mẫu triển khai
                <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
              </a>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {items.map((item, index) => {
                const active = checked.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="checkbox"
                    aria-checked={active}
                    onClick={() => toggle(item.id)}
                    className={cn(
                      "group flex min-h-[92px] flex-col rounded-xl border p-3.5 text-left transition-all",
                      active
                        ? "border-lime/35 bg-lime/[0.09]"
                        : "border-white/[0.08] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.04]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "flex h-5 w-5 items-center justify-center rounded-md border transition-colors",
                          active
                            ? "border-lime bg-lime text-forest"
                            : "border-white/20 text-transparent",
                        )}
                      >
                        {active ? (
                          <Check size={11} strokeWidth={3} />
                        ) : (
                          <Circle size={8} className="text-white/15" />
                        )}
                      </span>
                      <span className="font-mono text-[8px] text-white/20">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                    </div>
                    <p className="mt-3 text-[11.5px] font-semibold leading-[1.45] text-white/85">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[9.5px] leading-[1.5] text-white/35">{item.note}</p>
                  </button>
                );
              })}

              <div className="col-span-full mt-1 flex items-center gap-2 px-1 font-mono text-[9px] text-white/30">
                <ShieldCheck size={11} className="text-lime/60" />
                {checked.size} / {items.length} lớp đang được bật
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
