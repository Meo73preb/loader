import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  File as FileIcon,
  FileCheck2,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { formatBytes, sha256File, sha256Hex } from "../lib/hash";
import { integritySample } from "../lib/snippets";
import { CopyButton, SectionLabel } from "./ui";
import { cn } from "../utils/cn";

type Status = "idle" | "hashing" | "ready";

const normalizeDigest = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^sha-?256[\s:=]+/, "")
    .replace(/\s+/g, "");

export default function FileIntegrity() {
  const [status, setStatus] = useState<Status>("idle");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [hash, setHash] = useState("");
  const [expected, setExpected] = useState("");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const normalizedExpected = normalizeDigest(expected);
  const hasExpected = normalizedExpected.length > 0;
  const expectedValid = /^[a-f0-9]{64}$/.test(normalizedExpected);
  const isMatch = expectedValid && hash && normalizedExpected === hash;
  const isMismatch = expectedValid && hash && normalizedExpected !== hash;

  const hashSelectedFile = async (file: File) => {
    setStatus("hashing");
    setError("");
    setHash("");
    setFileName(file.name);
    setFileSize(file.size);
    try {
      const fileHash = await sha256File(file);
      setHash(fileHash);
      setStatus("ready");
    } catch {
      setStatus("idle");
      setHash("");
      setError("Không thể đọc tệp này. Hãy thử một tệp khác.");
    }
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void hashSelectedFile(file);
  };

  const useSample = () => {
    const file = new File([integritySample.content], integritySample.name, {
      type: "text/plain",
    });
    void hashSelectedFile(file);
    setExpected(sha256Hex(integritySample.content));
  };

  const reset = () => {
    setFileName("");
    setFileSize(0);
    setHash("");
    setStatus("idle");
    setError("");
    setExpected("");
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <section id="integrity" className="border-t border-line/80 py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="grid gap-10 lg:grid-cols-[0.78fr_1.22fr] lg:gap-14">
          <div className="lg:pt-2">
            <SectionLabel index="05">Công cụ / file integrity</SectionLabel>
            <h2 className="mt-5 text-[clamp(2rem,4vw,3.35rem)] font-extrabold leading-[1.06] tracking-[-0.055em] text-forest">
              Tải về.
              <br />
              Băm lại.
              <br />
              <span className="relative inline-block">
                <span className="absolute inset-x-0 bottom-1 h-2.5 -rotate-1 bg-lime" />
                <span className="relative">Đối chiếu.</span>
              </span>
            </h2>
            <p className="mt-5 max-w-[420px] text-[14px] leading-[1.8] text-moss">
              Mã băm là “dấu vân tay” của tệp. Nếu chỉ một byte thay đổi, SHA-256 sẽ khác hoàn toàn.
              Đây là cách nhanh nhất để kiểm tra bản tải về có còn nguyên vẹn.
            </p>

            <div className="mt-7 space-y-3">
              {[
                { step: "01", title: "Chọn tệp", body: "Tệp được xử lý ngay trên thiết bị." },
                { step: "02", title: "Tính SHA-256", body: "64 ký tự hex được tạo cục bộ." },
                { step: "03", title: "So khớp", body: "Đối chiếu với mã nhà phát hành công bố." },
              ].map((item, index) => (
                <div key={item.step} className="flex items-start gap-3">
                  <span className="mono-label mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-cream text-forest">
                    {item.step}
                  </span>
                  <div>
                    <p className="text-[12.5px] font-semibold text-forest">{item.title}</p>
                    <p className="mt-0.5 text-[11.5px] leading-5 text-moss">{item.body}</p>
                  </div>
                  {index < 2 && <span className="ml-auto hidden h-px w-5 bg-line sm:block" />}
                </div>
              ))}
            </div>

            <div className="mt-7 inline-flex items-center gap-2 rounded-full border border-line bg-cream px-3 py-2 text-[11px] text-moss">
              <LockKeyhole size={12} className="text-forest" />
              Không upload · không lưu · không tracking
            </div>
          </div>

          <div className="rounded-[24px] border border-line bg-cream p-4 shadow-[0_22px_65px_-45px_rgba(16,28,21,0.65)] sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest text-lime">
                  <FileCheck2 size={16} />
                </span>
                <div>
                  <p className="mono-label text-forest">integrity checker</p>
                  <p className="mt-0.5 font-mono text-[9px] text-moss/60">SHA-256 / local only</p>
                </div>
              </div>
              <span className="mono-label rounded-full border border-line bg-paper px-2.5 py-1.5 text-moss">
                drag & drop
              </span>
            </div>

            <div className="mt-5">
              {!fileName ? (
                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={cn(
                    "relative flex min-h-[180px] flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-8 text-center transition-colors",
                    dragging
                      ? "border-forest bg-lime/15"
                      : "border-line-dark/25 bg-paper/70 hover:border-forest/45 hover:bg-paper",
                  )}
                >
                  <input
                    ref={inputRef}
                    type="file"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void hashSelectedFile(file);
                    }}
                  />
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-cream text-forest shadow-sm">
                    <UploadCloud size={21} strokeWidth={1.8} />
                  </span>
                  <p className="mt-3.5 text-[13px] font-semibold text-forest">
                    Kéo thả tệp vào đây
                  </p>
                  <p className="mt-1 text-[11px] text-moss">hoặc chọn từ thiết bị của bạn</p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="rounded-full bg-forest px-4 py-2 text-[11px] font-semibold text-cream transition-colors hover:bg-forest-deep"
                    >
                      Chọn tệp
                    </button>
                    <button
                      type="button"
                      onClick={useSample}
                      className="rounded-full border border-line bg-cream px-3 py-2 text-[11px] font-medium text-moss transition-colors hover:border-forest/30 hover:text-forest"
                    >
                      Dùng tệp mẫu
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-line bg-paper/70 p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-cream text-forest">
                      {status === "hashing" ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <FileIcon size={18} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-forest">{fileName}</p>
                      <p className="mt-0.5 font-mono text-[9.5px] text-moss">
                        {formatBytes(fileSize)} ·{" "}
                        {status === "hashing"
                          ? "đang băm..."
                          : hash
                            ? "SHA-256 hoàn tất"
                            : "không thể đọc"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={reset}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-cream text-moss hover:text-forest"
                      aria-label="Xoá tệp đã chọn"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  {hash && (
                    <div className="mt-3 rounded-xl border border-line bg-cream p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="mono-label text-moss/60">mã băm tính được</span>
                        <CopyButton value={hash} compact label="Chép" />
                      </div>
                      <p className="mt-2 break-all font-mono text-[10.5px] leading-[1.7] text-forest/80">
                        {hash}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {error && (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-coral">
                  <AlertTriangle size={12} /> {error}
                </p>
              )}
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="expected-hash" className="mono-label text-moss">
                  mã SHA-256 gốc cần đối chiếu
                </label>
                <span className="font-mono text-[9px] text-moss/50">
                  {normalizedExpected.length}/64
                </span>
              </div>
              <div className="relative mt-2">
                <input
                  id="expected-hash"
                  value={expected}
                  onChange={(event) => setExpected(event.target.value)}
                  spellCheck={false}
                  placeholder="Dán 64 ký tự hex từ nhà phát hành..."
                  className={cn(
                    "w-full rounded-xl border bg-paper/60 py-3 pl-3 pr-9 font-mono text-[10.5px] text-forest outline-none transition-colors placeholder:text-moss/45 focus:bg-cream",
                    hasExpected && !expectedValid
                      ? "border-coral/60"
                      : isMatch
                        ? "border-forest/60"
                        : "border-line focus:border-forest/40",
                  )}
                />
                {expected && (
                  <button
                    type="button"
                    onClick={() => setExpected("")}
                    className="absolute right-2.5 top-1/2 flex -translate-y-1/2 text-moss/50 hover:text-forest"
                    aria-label="Xoá mã đối chiếu"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              {hasExpected && !expectedValid && (
                <p className="mt-1.5 text-[10px] text-coral">
                  Mã cần đúng 64 ký tự hex (0–9, a–f).
                </p>
              )}
            </div>

            <div
              className={cn(
                "mt-4 flex min-h-[62px] items-center gap-3 rounded-xl border px-4 py-3",
                isMatch
                  ? "border-[#a9ca71] bg-[#e9f2d1]"
                  : isMismatch
                    ? "border-coral/35 bg-coral/[0.08]"
                    : "border-line bg-paper/60",
              )}
              aria-live="polite"
            >
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                  isMatch
                    ? "bg-forest text-lime"
                    : isMismatch
                      ? "bg-coral text-white"
                      : "bg-line/60 text-moss",
                )}
              >
                {isMatch ? (
                  <CheckCircle2 size={16} />
                ) : isMismatch ? (
                  <AlertTriangle size={15} />
                ) : (
                  <ShieldCheck size={16} />
                )}
              </span>
              <div>
                <p className="mono-label text-forest">
                  {isMatch
                    ? "toàn vẹn / khớp"
                    : isMismatch
                      ? "cảnh báo / sai lệch"
                      : "đang chờ đối chiếu"}
                </p>
                <p className="mt-1 text-[11px] leading-4 text-moss">
                  {isMatch
                    ? "Tệp khớp với mã gốc. Không phát hiện thay đổi."
                    : isMismatch
                      ? "Mã không khớp. Tệp có thể đã bị sửa hoặc không đúng phiên bản."
                      : hash
                        ? "Dán mã gốc để kiểm tra tính toàn vẹn."
                        : "Chọn một tệp để bắt đầu tính mã băm."}
                </p>
              </div>
            </div>

            <p className="mt-3 flex items-center gap-1.5 font-mono text-[9px] leading-4 text-moss/60">
              <LockKeyhole size={10} className="shrink-0" />
              Tệp không rời khỏi trình duyệt. Mã băm không bảo vệ tệp khỏi bị thay thế.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
