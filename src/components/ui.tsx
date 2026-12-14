import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../utils/cn";

export function useCopy(timeout = 1800) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => window.clearTimeout(timer.current);
  }, []);

  const copy = useCallback(
    async (value: string) => {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        const element = document.createElement("textarea");
        element.value = value;
        element.style.position = "fixed";
        element.style.opacity = "0";
        document.body.appendChild(element);
        element.select();
        document.execCommand("copy");
        document.body.removeChild(element);
      }
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), timeout);
    },
    [timeout],
  );

  return { copied, copy };
}

export function CopyButton({
  value,
  label = "Sao chép",
  dark = false,
  compact = false,
  className,
}: {
  value: string;
  label?: string;
  dark?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const { copied, copy } = useCopy();

  return (
    <button
      type="button"
      onClick={() => copy(value)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border text-[11px] font-medium transition-colors",
        compact ? "px-2.5 py-1.5" : "px-3 py-1.5",
        dark
          ? "border-white/15 bg-white/5 text-white/70 hover:border-lime/50 hover:text-lime"
          : "border-line bg-white/60 text-moss hover:border-forest/30 hover:text-forest",
        className,
      )}
      aria-label={`${label} ${value ? "nội dung" : ""}`.trim()}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? "Đã chép" : label}
    </button>
  );
}

export function SectionLabel({
  index,
  children,
  dark = false,
}: {
  index: string;
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-3", dark ? "text-lime" : "text-moss")}>
      <span
        className={cn(
          "mono-label flex h-5 min-w-5 items-center justify-center rounded-[5px] border px-1.5",
          dark ? "border-lime/30 bg-lime/10 text-lime" : "border-line bg-cream text-forest",
        )}
      >
        {index}
      </span>
      <span className="mono-label">{children}</span>
      <span className={cn("h-px w-8", dark ? "bg-lime/25" : "bg-line")} />
    </div>
  );
}
