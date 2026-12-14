import { useEffect, useState } from "react";
import { ArrowUpRight, Menu, ShieldCheck, X } from "lucide-react";
import { cn } from "../utils/cn";

const links = [
  { label: "Tổng quan", href: "#overview" },
  { label: "Nguyên lý", href: "#principles" },
  { label: "Toàn vẹn", href: "#integrity" },
  { label: "Kiến trúc", href: "#architecture" },
  { label: "Mã nguồn", href: "#code" },
  { label: "Deploy kit", href: "#deploy" },
];

export default function Header() {
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(height > 0 ? Math.min(100, (window.scrollY / height) * 100) : 0);
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 border-b transition-colors duration-300",
        scrolled ? "border-line bg-paper/92 backdrop-blur-xl" : "border-transparent bg-paper/70 backdrop-blur-md",
      )}
    >
      <div className="mx-auto flex h-[72px] max-w-[1320px] items-center justify-between px-5 sm:px-8 lg:px-10">
        <a href="#top" className="group flex items-center gap-3" aria-label="HashLab — về đầu trang">
          <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-forest text-lime shadow-[0_6px_18px_rgba(12,42,28,0.18)] transition-transform group-hover:-rotate-3">
            <ShieldCheck size={19} strokeWidth={2.2} />
          </span>
          <span className="flex items-baseline gap-1 text-[21px] font-extrabold tracking-[-0.055em] text-ink">
            hashlab<span className="text-coral">.</span>
          </span>
          <span className="mono-label ml-1 hidden rounded-full border border-line px-2 py-[5px] text-moss xl:inline-flex">
            field guide / 2026
          </span>
        </a>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Điều hướng chính">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-moss transition-colors hover:bg-white/70 hover:text-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <div className="mono-label mr-1 hidden items-center gap-2 text-moss xl:flex">
            <span className="status-dot h-1.5 w-1.5 rounded-full bg-forest" />
            local / no uploads
          </div>
          <a
            href="#lab"
            className="group hidden items-center gap-2 rounded-full bg-forest px-4 py-2.5 text-[13px] font-semibold text-cream transition-all hover:bg-forest-deep sm:inline-flex"
          >
            Mở hash lab
            <ArrowUpRight
              size={15}
              className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </a>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-cream text-ink lg:hidden"
            aria-expanded={open}
            aria-label={open ? "Đóng menu" : "Mở menu"}
          >
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 h-[2px] bg-transparent">
        <div
          className="h-full bg-lime-strong transition-[width] duration-150"
          style={{ width: `${progress}%` }}
        />
      </div>

      {open && (
        <div className="absolute inset-x-3 top-[78px] rounded-2xl border border-line bg-cream p-2 shadow-[0_20px_60px_rgba(16,28,21,0.16)] lg:hidden">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium text-ink hover:bg-paper"
            >
              {link.label}
              <ArrowUpRight size={15} className="text-moss" />
            </a>
          ))}
          <a
            href="#lab"
            onClick={() => setOpen(false)}
            className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-cream"
          >
            Mở hash lab <ArrowUpRight size={15} />
          </a>
        </div>
      )}
    </header>
  );
}
