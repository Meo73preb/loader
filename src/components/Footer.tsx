import { ArrowUpRight, ShieldCheck } from "lucide-react";

const columns = [
  {
    title: "Khám phá",
    links: [
      { label: "SHA-256 là gì?", href: "#overview" },
      { label: "Bốn nguyên lý", href: "#principles" },
      { label: "Hiệu ứng tuyết lở", href: "#avalanche" },
      { label: "Kiến trúc phòng thủ", href: "#architecture" },
    ],
  },
  {
    title: "Công cụ",
    links: [
      { label: "Hash Lab", href: "#lab" },
      { label: "Kiểm tra tệp", href: "#integrity" },
      { label: "Chunk simulator", href: "#simulator" },
      { label: "Thư viện mã", href: "#code" },
      { label: "Deploy kit (.zip)", href: "#deploy" },
    ],
  },
  {
    title: "Nguyên tắc",
    links: [
      { label: "Không tin client", href: "#architecture" },
      { label: "Bí mật thuộc server", href: "#architecture" },
      { label: "Chống replay", href: "#simulator" },
      { label: "Defense in depth", href: "#checklist" },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-forest bg-forest-deep text-cream">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
      <div className="mx-auto max-w-[1320px] px-5 py-12 sm:px-8 sm:py-16 lg:px-10">
        <div className="grid gap-10 lg:grid-cols-[1.25fr_1.75fr]">
          <div>
            <a href="#top" className="inline-flex items-center gap-3" aria-label="HashLab — về đầu trang">
              <span className="flex h-9 w-9 items-center justify-center rounded-[11px] border border-lime/25 bg-lime/10 text-lime">
                <ShieldCheck size={19} />
              </span>
              <span className="text-[21px] font-extrabold tracking-[-0.055em] text-white">
                hashlab<span className="text-coral">.</span>
              </span>
            </a>
            <p className="mt-4 max-w-[340px] text-[12.5px] leading-[1.8] text-white/45">
              Một cẩm nang tương tác về SHA-256, toàn vẹn dữ liệu và cách xây lớp bảo vệ thực tế cho
              ứng dụng chạy phía client.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono text-[9px] text-white/40">
              <span className="status-dot h-1.5 w-1.5 rounded-full bg-lime" />
              FIPS 180-4 · local-first tools
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {columns.map((column) => (
              <div key={column.title}>
                <p className="mono-label text-lime/55">{column.title}</p>
                <ul className="mt-4 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        className="group inline-flex items-center gap-1.5 text-[11.5px] text-white/48 transition-colors hover:text-white"
                      >
                        {link.label}
                        <ArrowUpRight
                          size={10}
                          className="opacity-0 transition-opacity group-hover:opacity-100"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-5 border-t border-white/[0.08] pt-6 md:flex-row md:items-start">
          <p className="max-w-[660px] text-[10px] leading-[1.7] text-white/28">
            © 2026 HashLab. Nội dung và mã tham khảo chỉ nhằm mục đích giáo dục. Chỉ kiểm thử bảo
            mật trên hệ thống bạn sở hữu hoặc được cấp phép. Không có biện pháp client-side nào đảm
            bảo chống bẻ khóa tuyệt đối.
          </p>
          <div className="flex shrink-0 items-center gap-4 font-mono text-[9px] text-white/30">
            <span>vi / 2026</span>
            <span className="h-3 w-px bg-white/15" />
            <a href="#top" className="transition-colors hover:text-lime">
              Lên đầu trang ↑
            </a>
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none select-none overflow-hidden px-3 pb-1 text-center text-[clamp(5rem,18vw,15rem)] font-extrabold leading-[0.7] tracking-[-0.075em] text-white/[0.035]"
      >
        hashlab.
      </div>
    </footer>
  );
}
