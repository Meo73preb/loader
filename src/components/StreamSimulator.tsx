import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Circle,
  Info,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { sha256Hex } from "../lib/hash";
import { SectionLabel } from "./ui";
import { cn } from "../utils/cn";

type Step = {
  pct: number;
  name: string;
  endpoint: string;
  code: string;
  note: string;
};

const steps: Step[] = [
  {
    pct: 0,
    name: "Livekeep handshake",
    endpoint: "POST /livekeep",
    code: "local ok = loadstring(keep.Body)()\nassert(ok and protectedEnv._ready)",
    note: "Local checker phối hợp với server để xác nhận phiên.",
  },
  {
    pct: 6,
    name: "Khởi tạo vùng nhớ",
    endpoint: "GET /stream?step=6",
    code: "_M._dec = function(t)\n  -- giải mã chuỗi trong env\nend",
    note: "Tạo protected env và khoá metatable.",
  },
  {
    pct: 14,
    name: "Nạp tên service",
    endpoint: "GET /stream?step=14",
    code: '_M._pName = _M._dec({85,113,102,126,106,119,120})',
    note: "Dữ liệu quan trọng chỉ được giải mã trong bộ nhớ.",
  },
  {
    pct: 28,
    name: "Lấy LocalPlayer",
    endpoint: "GET /stream?step=28",
    code: "_M._lp = game:GetService(_M._pName).LocalPlayer",
    note: "Chunk tiếp theo phụ thuộc trạng thái của chunk trước.",
  },
  {
    pct: 36,
    name: "Chờ Character",
    endpoint: "GET /stream?step=36",
    code: "_M._char = _M._lp.Character\n  or _M._lp.CharacterAdded:Wait()",
    note: "Session giữ trạng thái, không nhả toàn bộ payload.",
  },
  {
    pct: 69,
    name: "Giải mã thông điệp",
    endpoint: "GET /stream?step=69",
    code: "_M._msg = _M._dec({90,106,113,104,116,114,106})",
    note: "Dead code siêu nhẹ được xen giữa các đoạn thật.",
  },
  {
    pct: 70,
    name: "Nạp chức năng",
    endpoint: "GET /stream?step=70",
    code: "_M._exec = function()\n  -- logic chính\nend",
    note: "Chỉ nạp đúng phần cần dùng, giảm bề mặt phơi bày.",
  },
  {
    pct: 100,
    name: "Kích hoạt & tự huỷ",
    endpoint: "GET /stream?step=100",
    code: "_M._exec()\n_M._wipe()\ncollectgarbage('collect')",
    note: "Chạy chức năng, xoá dấu vết và đóng phiên.",
  },
];

const makeNonce = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`.toUpperCase();

export default function StreamSimulator() {
  const [current, setCurrent] = useState(-1);
  const [running, setRunning] = useState(false);
  const [nonce, setNonce] = useState("local-demo");
  const terminalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!running) return;
    if (current >= steps.length - 1) {
      setRunning(false);
      return;
    }
    const timeout = window.setTimeout(
      () => setCurrent((value) => Math.min(value + 1, steps.length - 1)),
      current === -1 ? 260 : 650,
    );
    return () => window.clearTimeout(timeout);
  }, [running, current]);

  const logs = useMemo(() => {
    if (current < 0) {
      return [
        { tone: "muted", text: "[idle] Sẵn sàng mô phỏng phiên tải an toàn." },
        { tone: "muted", text: "[hint] Nhấn “Chạy mô phỏng” để bắt đầu." },
      ];
    }

    const lines: { tone: string; text: string }[] = [
      { tone: "system", text: `[boot] session ${nonce} · server handshake` },
    ];

    let signatureChain = sha256Hex(nonce);
    for (let index = 0; index <= current; index += 1) {
      const step = steps[index];
      signatureChain = sha256Hex(`${signatureChain}|${step.pct}|${step.name}`);
      const signature = signatureChain.slice(0, 14);
      lines.push({
        tone: "network",
        text: `[net] ${step.endpoint} → 200 OK`,
      });
      lines.push({
        tone: "verify",
        text: `[verify] rolling signature ✓ ${signature}…`,
      });
      lines.push({
        tone: index === steps.length - 1 ? "success" : "system",
        text: `[env] ${step.pct}% · ${step.name}`,
      });
    }

    if (current === steps.length - 1) {
      lines.push({
        tone: "success",
        text: "[done] protected env ready · session closed · memory wiped",
      });
    }

    return lines;
  }, [current, nonce]);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logs]);

  const start = () => {
    setNonce(makeNonce());
    setCurrent(-1);
    setRunning(true);
  };

  const reset = () => {
    setRunning(false);
    setCurrent(-1);
    setNonce("local-demo");
  };

  const activeStep = current >= 0 ? steps[current] : null;
  const currentPct = activeStep?.pct ?? 0;
  const isDone = current === steps.length - 1;

  return (
    <section id="simulator" className="border-t border-line/80 py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <SectionLabel index="09">Sandbox / chunked streaming</SectionLabel>
            <h2 className="mt-5 max-w-[700px] text-[clamp(2rem,4vw,3.3rem)] font-extrabold leading-[1.06] tracking-[-0.055em] text-forest">
              Từ 0% đến 100%.
              <br />
              Không một lần tải trọn vẹn.
            </h2>
          </div>
          <p className="max-w-[380px] text-[13px] leading-[1.75] text-moss">
            Mô phỏng luồng SHA-256 cuốn chiếu: mỗi chặng cần chữ ký của chặng trước, mỗi chunk chạy
            trong cùng một môi trường cô lập.
          </p>
        </div>

        <div className="relative mt-8 overflow-hidden rounded-[28px] border border-line bg-cream p-3.5 shadow-[0_24px_70px_-45px_rgba(16,28,21,0.7)] sm:p-5 lg:p-6">
          <div className="pointer-events-none absolute right-0 top-0 h-56 w-56 rounded-full bg-lime/10 blur-3xl" />

          <div className="relative flex flex-col justify-between gap-4 border-b border-line pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest text-lime">
                <Terminal size={15} />
              </span>
              <div>
                <p className="mono-label text-forest">secure loader / simulator</p>
                <p className="mt-0.5 font-mono text-[9px] text-moss/60">
                  session_{nonce.toLowerCase()} · không gọi mạng thật
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-wide",
                  running
                    ? "border-[#a9ca71] bg-[#e7f1cf] text-forest"
                    : isDone
                      ? "border-forest/20 bg-[#e7f1cf] text-forest"
                      : "border-line bg-paper text-moss",
                )}
              >
                {running ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : (
                  <Circle size={8} className={isDone ? "fill-forest text-forest" : "text-moss/50"} />
                )}
                {running ? "đang tải" : isDone ? "hoàn tất" : "chờ chạy"}
              </span>
              <button
                type="button"
                onClick={reset}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-paper text-moss transition-colors hover:text-forest"
                aria-label="Đặt lại mô phỏng"
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                onClick={start}
                disabled={running}
                className="inline-flex items-center gap-1.5 rounded-full bg-forest px-3.5 py-2 text-[11px] font-semibold text-cream transition-colors hover:bg-forest-deep disabled:cursor-wait disabled:opacity-60"
              >
                <Play size={12} className={running ? "fill-cream" : ""} />
                {isDone ? "Chạy lại" : running ? "Đang tải..." : "Chạy mô phỏng"}
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-line bg-paper/60 p-3.5">
            <div className="flex items-end justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="text-[30px] font-extrabold leading-none tracking-[-0.06em] text-forest">
                  {String(currentPct).padStart(currentPct === 100 ? 3 : 2, "0")}%
                </span>
                <span className="hidden h-7 w-px bg-line sm:block" />
                <div className="hidden sm:block">
                  <p className="text-[11px] font-semibold text-forest">
                    {activeStep ? activeStep.name : "Chưa bắt đầu phiên"}
                  </p>
                  <p className="mt-0.5 font-mono text-[9px] text-moss">
                    {activeStep ? activeStep.endpoint : "press run to start"}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[9px] text-moss/60">
                {current < 0 ? 0 : current + 1} / {steps.length} chunks
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-line/60">
              <div
                className="relative h-full rounded-full bg-forest transition-[width] duration-500 ease-out"
                style={{ width: `${currentPct}%` }}
              >
                <span className="absolute inset-y-0 right-0 w-5 bg-gradient-to-r from-transparent to-lime/60" />
              </div>
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[8px] text-moss/40">
              <span>0</span>
              <span>6</span>
              <span>14</span>
              <span>28</span>
              <span>36</span>
              <span>69</span>
              <span>70</span>
              <span>100</span>
            </div>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[0.78fr_1.22fr]">
            <div className="rounded-xl border border-line bg-paper/40 p-2">
              <div className="flex items-center justify-between px-2 pb-2 pt-1">
                <span className="mono-label text-moss/70">lộ trình chunk</span>
                <span className="font-mono text-[8px] text-moss/45">sha chain</span>
              </div>
              <div className="space-y-0.5">
                {steps.map((step, index) => {
                  const done = index < current;
                  const active = index === current;
                  return (
                    <div
                      key={`${step.pct}-${step.name}`}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2 py-[7px] transition-colors",
                        active ? "bg-[#e6efd1]" : "bg-transparent",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border font-mono text-[7px]",
                          done
                            ? "border-forest bg-forest text-lime"
                            : active
                              ? "border-forest bg-lime text-forest"
                              : "border-line bg-cream text-moss/45",
                        )}
                      >
                        {done ? <Check size={8} strokeWidth={3} /> : step.pct === 100 ? "∞" : index}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-[10.5px]",
                          active
                            ? "font-semibold text-forest"
                            : done
                              ? "text-forest/70"
                              : "text-moss/65",
                        )}
                      >
                        {step.name}
                      </span>
                      <span
                        className={cn(
                          "font-mono text-[8.5px]",
                          active ? "text-forest" : "text-moss/40",
                        )}
                      >
                        {step.pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0">
              <div className="overflow-hidden rounded-xl border border-forest/20 bg-forest-deep">
                <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-coral/80" />
                    <span className="h-2 w-2 rounded-full bg-[#d5c85c]/80" />
                    <span className="h-2 w-2 rounded-full bg-lime/80" />
                  </div>
                  <span className="font-mono text-[8.5px] text-white/30">session.log</span>
                  <span className="font-mono text-[8px] text-lime/50">● live</span>
                </div>
                <div
                  ref={terminalRef}
                  className="h-[247px] overflow-y-auto px-3.5 py-3 font-mono text-[9.5px] leading-[1.8] sm:h-[266px] sm:text-[10px]"
                  aria-live="polite"
                >
                  {logs.map((line, index) => (
                    <div key={`${line.text}-${index}`} className="flex gap-2">
                      <span className="shrink-0 text-white/15">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={cn(
                          "break-all",
                          line.tone === "success"
                            ? "text-lime"
                            : line.tone === "network"
                              ? "text-white/55"
                              : line.tone === "verify"
                                ? "text-[#a8c8b6]"
                                : line.tone === "system"
                                  ? "text-white/70"
                                  : "text-white/30",
                        )}
                      >
                        {line.text}
                      </span>
                    </div>
                  ))}
                  {running && (
                    <div className="mt-1 flex items-center gap-2 text-lime/60">
                      <span className="inline-block h-2.5 w-1 bg-lime/80" />
                      <span className="text-[9px]">fetching signed chunk...</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-line bg-paper/60 px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="mono-label text-moss/65">
                    {activeStep ? `chunk ${activeStep.pct}%` : "chờ lệnh"}
                  </span>
                  {activeStep && (
                    <span className="flex items-center gap-1.5 font-mono text-[8.5px] text-forest">
                      <ShieldCheck size={10} />
                      signature verified
                    </span>
                  )}
                </div>
                <pre className="mt-2 min-h-[38px] whitespace-pre-wrap break-words font-mono text-[10px] leading-[1.65] text-forest/75">
                  {activeStep ? activeStep.code : "// Mỗi chunk chỉ chạy sau khi chữ ký hợp lệ."}
                </pre>
                <p className="mt-1.5 border-t border-line/70 pt-2 text-[10px] leading-4 text-moss">
                  {activeStep ? activeStep.note : "Nhấn chạy để xem chuỗi cuốn chiếu hoạt động."}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-line bg-paper/60 px-3.5 py-3 text-[10.5px] leading-[1.6] text-moss">
            <Info size={13} className="mt-0.5 shrink-0 text-forest" />
            <p>
              Đây là mô phỏng giáo dục, không phải server thật. Chunk streaming và obfuscation chỉ
              làm chậm attacker; quyết định cấp quyền quan trọng vẫn phải nằm trên server.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
