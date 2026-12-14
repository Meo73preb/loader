import {
  AlertTriangle,
  ArrowDown,
  Binary,
  Blocks,
  Droplets,
  FileCheck2,
  KeyRound,
  LockKeyhole,
  MoveRight,
  Orbit,
  Wind,
} from "lucide-react";
import { chunkDigest, sha256Hex } from "../lib/hash";
import { SectionLabel } from "./ui";

const principles = [
  {
    number: "01",
    icon: Droplets,
    title: "Mất mát có chủ đích",
    description:
      "Mọi kích thước đầu vào đều bị nén về 256 bit. Như xay một rổ trái cây thành sinh tố, bạn không thể tách ngược để biết chính xác từng quả ban đầu.",
    tag: "nén → 256 bit",
  },
  {
    number: "02",
    icon: Binary,
    title: "Phép toán một chiều",
    description:
      "Dịch bit, XOR, AND và cộng modulo 2³² tạo ra vô số cặp giá trị cho cùng một kết quả. Không có phương trình nào để truy ngược giá trị gốc.",
    tag: "bitwise + mod 2³²",
  },
  {
    number: "03",
    icon: Wind,
    title: "Hiệu ứng tuyết lở",
    description:
      "Chỉ cần thêm một dấu cách hoặc đổi một chữ hoa, đầu ra đã khác gần như hoàn toàn. Không có quy luật tuyến tính để dò ngược từng bước.",
    tag: "1 bit đổi → mọi thứ đổi",
  },
  {
    number: "04",
    icon: Orbit,
    title: "Không gian kết quả",
    description:
      "Có 2²⁵⁶ đầu ra có thể — khoảng 1,15 × 10⁷⁷. Cách duy nhất để tìm lại dữ liệu là vét cạn, điều mà siêu máy tính cũng cần hàng tỷ năm.",
    tag: "≈ 1,15 × 10⁷⁷ khả năng",
  },
];

const applications = [
  {
    icon: KeyRound,
    title: "Lưu trữ mật khẩu",
    description:
      "Hệ thống có thể lưu dấu vân tay thay vì mật khẩu thật. Thực tế nên dùng Argon2 hoặc bcrypt với salt riêng cho từng tài khoản.",
    meta: "password storage",
    accent: "dark",
  },
  {
    icon: Blocks,
    title: "Blockchain & Bitcoin",
    description:
      "SHA-256 liên kết các khối giao dịch, tạo bằng chứng công việc và xác thực tính toàn vẹn của chuỗi.",
    meta: "blockchain integrity",
    accent: "light",
  },
  {
    icon: FileCheck2,
    title: "Toàn vẹn tệp tin",
    description:
      "Đối chiếu mã băm giúp phát hiện một byte bị sửa, phần mềm bị chèn mã độc hoặc bản tải về không còn nguyên gốc.",
    meta: "integrity check",
    accent: "lime",
  },
];

export default function Overview() {
  const example = sha256Hex("Xin chào, HashLab!");
  const groups = chunkDigest(example, 4);

  return (
    <>
      <section id="overview" className="border-t border-line/80 py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
          <div className="grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16">
            <div>
              <SectionLabel index="01">Hiểu đúng trước khi dùng</SectionLabel>
              <h2 className="mt-5 max-w-[520px] text-[clamp(2rem,4vw,3.5rem)] font-extrabold leading-[1.06] tracking-[-0.055em] text-forest">
                Không mã hoá.
                <br />
                Chỉ tạo bằng chứng.
              </h2>
              <p className="mt-5 max-w-[460px] text-[14.5px] leading-[1.8] text-moss">
                SHA-256 là hàm băm một chiều, không phải thuật toán mã hoá. Nó không giữ bí mật
                nội dung — nó tạo ra một dấu vân tay để chứng minh dữ liệu là gì và có bị thay đổi
                hay không.
              </p>
              <div className="mt-7 inline-flex items-start gap-3 rounded-xl border border-line bg-cream p-4">
                <LockKeyhole size={16} className="mt-0.5 shrink-0 text-forest" />
                <p className="max-w-[360px] text-[12px] leading-[1.7] text-moss">
                  Muốn giấu nội dung, bạn cần <strong className="text-ink">encryption</strong>. Muốn
                  chứng minh nội dung không bị sửa, bạn cần{" "}
                  <strong className="text-ink">hashing</strong>.
                </p>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-[24px] border border-line bg-cream p-5 shadow-[0_16px_45px_-35px_rgba(16,28,21,0.7)] sm:p-7">
              <div className="dot-grid pointer-events-none absolute inset-0 opacity-[0.2] [mask-image:linear-gradient(to_bottom_right,transparent,black,transparent)]" />
              <div className="relative">
                <div className="flex items-center justify-between gap-4">
                  <span className="mono-label text-moss">pipeline / one-way</span>
                  <span className="mono-label rounded-full border border-line bg-paper px-2.5 py-1 text-forest">
                    sha—256
                  </span>
                </div>

                <div className="mt-5 grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1.1fr_auto_1.15fr]">
                  <div className="rounded-2xl border border-line bg-paper/80 p-4">
                    <span className="mono-label text-moss/60">input</span>
                    <div className="mt-3 space-y-2">
                      {["một chữ cái", "mật khẩu", "cả một bộ phim"].map((item, index) => (
                        <div
                          key={item}
                          className="flex items-center gap-2 rounded-lg border border-line/80 bg-cream px-2.5 py-2 text-[11px] text-moss"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-forest/35" />
                          {item}
                          <span className="ml-auto font-mono text-[8px] text-moss/50">
                            0{index + 1}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 font-mono text-[9px] leading-4 text-moss/55">
                      kích thước bất kỳ
                    </p>
                  </div>

                  <div className="hidden items-center justify-center sm:flex">
                    <MoveRight size={14} className="text-moss/40" />
                  </div>
                  <div className="flex items-center justify-center sm:hidden">
                    <ArrowDown size={14} className="text-moss/40" />
                  </div>

                  <div className="relative overflow-hidden rounded-2xl bg-forest p-4 text-cream">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_0%,rgba(201,244,91,0.18),transparent_58%)]" />
                    <div className="relative">
                      <span className="mono-label text-lime/60">compress</span>
                      <div className="mt-4 flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-lime/20 bg-lime/10">
                          <Binary size={18} className="text-lime" />
                        </span>
                        <div>
                          <p className="text-[13px] font-semibold">64 vòng</p>
                          <p className="mt-0.5 font-mono text-[9px] text-white/45">
                            bitwise + modular
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 flex gap-1">
                        {Array.from({ length: 16 }).map((_, index) => (
                          <span
                            key={index}
                            className="h-5 flex-1 rounded-[1px]"
                            style={{
                              backgroundColor: `rgba(201, 244, 91, ${0.16 + (index % 5) * 0.12})`,
                            }}
                          />
                        ))}
                      </div>
                      <p className="mt-3 font-mono text-[9px] leading-4 text-white/40">
                        512-bit blocks
                      </p>
                    </div>
                  </div>

                  <div className="hidden items-center justify-center sm:flex">
                    <MoveRight size={14} className="text-moss/40" />
                  </div>
                  <div className="flex items-center justify-center sm:hidden">
                    <ArrowDown size={14} className="text-moss/40" />
                  </div>

                  <div className="rounded-2xl border border-forest/15 bg-[#e7eddc] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono-label text-forest/60">digest</span>
                      <span className="mono-label rounded-full bg-lime px-2 py-0.5 text-[8px] text-forest">
                        256-bit
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-1 font-mono text-[9.5px] leading-4 text-forest/80 sm:text-[10px]">
                      {groups.map((group, index) => (
                        <span key={`${group}-${index}`}>{group}</span>
                      ))}
                    </div>
                    <div className="mt-3 border-t border-forest/10 pt-3">
                      <p className="flex items-center gap-1.5 font-mono text-[9px] text-forest/55">
                        <LockKeyhole size={10} />
                        không thể đảo ngược
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px] text-moss">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-forest" />
                    cùng đầu vào → cùng kết quả
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-coral" />
                    khác một bit → khác hoàn toàn
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div id="principles" className="mt-16 scroll-mt-28 sm:mt-20">
            <div className="flex flex-col justify-between gap-4 border-t border-line pt-8 sm:flex-row sm:items-end">
              <div>
                <SectionLabel index="02">Nguyên lý bất khả nghịch</SectionLabel>
                <h3 className="mt-4 text-[clamp(1.65rem,3vw,2.4rem)] font-extrabold tracking-[-0.045em] text-forest">
                  Bốn lý do không thể đi ngược.
                </h3>
              </div>
              <p className="max-w-[370px] text-[13px] leading-6 text-moss">
                Không có một “lỗ hổng” duy nhất nào. Tính một chiều được bảo đảm bởi nhiều lớp
                toán học cộng hưởng với nhau.
              </p>
            </div>

            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              {principles.map((item) => {
                const Icon = item.icon;
                return (
                  <article
                    key={item.number}
                    className="group relative overflow-hidden rounded-2xl border border-line bg-cream p-5 transition-all hover:-translate-y-0.5 hover:border-forest/20 hover:shadow-[0_16px_45px_-32px_rgba(16,28,21,0.6)] sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-paper text-forest transition-colors group-hover:bg-forest group-hover:text-lime">
                        <Icon size={18} strokeWidth={1.8} />
                      </span>
                      <span className="font-mono text-[11px] text-moss/40">{item.number}</span>
                    </div>
                    <h4 className="mt-5 text-[16px] font-bold tracking-[-0.025em] text-forest">
                      {item.title}
                    </h4>
                    <p className="mt-2 max-w-[450px] text-[12.5px] leading-[1.75] text-moss">
                      {item.description}
                    </p>
                    <div className="mt-5 inline-flex rounded-md border border-line/80 bg-paper px-2 py-1 font-mono text-[9px] text-moss/70">
                      {item.tag}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-line/80 py-16 sm:py-20">
        <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <SectionLabel index="03">Ứng dụng thực tế</SectionLabel>
              <h2 className="mt-4 max-w-[630px] text-[clamp(1.9rem,3.5vw,3rem)] font-extrabold leading-[1.1] tracking-[-0.05em] text-forest">
                Một dấu vân tay.
                <br className="hidden sm:block" /> Rất nhiều lớp tin cậy.
              </h2>
            </div>
            <div className="mono-label flex items-center gap-2 self-start rounded-full border border-line bg-cream px-3 py-2 text-moss sm:self-end">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-strong" />
              cùng một đầu vào = cùng một kết quả
            </div>
          </div>

          <div className="mt-8 grid gap-3 lg:grid-cols-3">
            {applications.map((item) => {
              const Icon = item.icon;
              const dark = item.accent === "dark";
              return (
                <article
                  key={item.title}
                  className={`group relative overflow-hidden rounded-[22px] border p-6 transition-transform hover:-translate-y-1 ${
                    dark
                      ? "border-forest bg-forest text-cream"
                      : item.accent === "lime"
                        ? "border-[#b9d483] bg-[#e6efd2] text-forest"
                        : "border-line bg-cream text-forest"
                  }`}
                >
                  {dark && (
                    <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-lime/10 blur-2xl" />
                  )}
                  <div className="relative flex min-h-[225px] flex-col">
                    <div className="flex items-center justify-between">
                      <span
                        className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                          dark ? "border-white/15 bg-white/[0.06] text-lime" : "border-forest/15 bg-white/40 text-forest"
                        }`}
                      >
                        <Icon size={19} strokeWidth={1.8} />
                      </span>
                      <span
                        className={`mono-label ${dark ? "text-white/35" : "text-forest/50"}`}
                      >
                        {item.meta}
                      </span>
                    </div>
                    <h3 className="mt-6 text-[18px] font-bold tracking-[-0.03em]">{item.title}</h3>
                    <p
                      className={`mt-2 max-w-[330px] text-[12.5px] leading-[1.75] ${
                        dark ? "text-white/55" : "text-forest/65"
                      }`}
                    >
                      {item.description}
                    </p>
                    <div
                      className={`mt-auto flex items-center gap-1.5 pt-5 font-mono text-[9px] ${
                        dark ? "text-lime/70" : "text-forest/50"
                      }`}
                    >
                      <span className="h-1 w-1 rounded-full bg-current" />
                      SHA-256 / trust layer
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-line bg-cream/70 px-4 py-3">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-coral" />
            <p className="text-[11px] leading-[1.65] text-moss">
              SHA-256 thuần quá nhanh để chống dò mật khẩu quy mô lớn. Với mật khẩu người dùng, hãy
              dùng hàm chậm có salt như Argon2id, scrypt hoặc bcrypt.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
