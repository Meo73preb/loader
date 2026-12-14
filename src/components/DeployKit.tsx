import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Boxes,
  CheckCircle2,
  Clock,
  Download,
  FileArchive,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  HardDrive,
  KeyRound,
  LockKeyhole,
  Radio,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { kitFiles, kitVersion, kitZipName, type KitFile } from "../lib/kitFiles";
import { kitZipBase64, kitZipBytes } from "../lib/kitZip";
import { CopyButton, SectionLabel } from "./ui";
import { cn } from "../utils/cn";

const localSnippet = `-- Người dùng chỉ cần dán key vào giữa [[ và ]]
getgenv().HashLabKey = ([[ nhap-key-o-day ]]):gsub("%s+", "")
loadstring(game:HttpGet("https://your-service.onrender.com/loader/bootstrap"))()`;

const steps = [
  {
    number: "01",
    title: "Sinh admin key",
    body: "Chạy script sinh key mạnh và hash. Chỉ đưa SHA lên Render.",
    command: "node tools/new-admin.js",
  },
  {
    number: "02",
    title: "Deploy Render",
    body: "Blueprint render.yaml + Node 20. Điền PUBLIC_URL và các secret.",
    command: "ADMIN_KEY_SHA256 = 64 ký tự hex",
  },
  {
    number: "03",
    title: "Upload payload & key",
    body: "Mở /admin, tạo key người dùng, upload payload có marker --@@CHUNK.",
    command: "GET https://your-app.onrender.com/admin",
  },
  {
    number: "04",
    title: "Phát loader",
    body: "Dán domain Render vào loader, gửi cho người dùng kèm key riêng.",
    command: "curl -s https://your-app.onrender.com/health",
  },
];

const envVars = [
  { name: "ADMIN_KEY_SHA256", note: "SHA-256 của admin key", tone: "coral" },
  { name: "KEY_PEPPER", note: "băm user key trước khi lưu", tone: "lime" },
  { name: "HWID_PEPPER", note: "băm HWID thiết bị", tone: "lime" },
  { name: "CLIENT_VERIFY_SALT", note: "HMAC chunk cho bootstrap", tone: "line" },
  { name: "ADMIN_SESSION_SECRET", note: "ký token admin", tone: "line" },
  { name: "PUBLIC_URL", note: "self-ping & URL công khai", tone: "line" },
];

const capabilities = [
  { icon: KeyRound, title: "Quản lý key", body: "Tạo, ban/mở khoá, xoá, giới hạn thiết bị, ngày hết hạn." },
  { icon: UploadCloud, title: "Payload động", body: "Upload, sửa, xoá hoặc đặt file mặc định ngay trên web." },
  { icon: ShieldCheck, title: "Admin bảo vệ", body: "Chỉ lưu SHA trong env, token ngắn hạn, rate limit, IP allowlist." },
  { icon: Radio, title: "Rolling SHA", body: "Mỗi chunk cần SHA trước đó; SHA cũ bị huỷ ngay sau khi dùng." },
  { icon: Clock, title: "Tự ping 5 phút", body: "In-process self-ping + script/GitHub Action ping bên ngoài." },
  { icon: Boxes, title: "Audit & vận hành", body: "Log 100 thao tác, trạng thái key, phiên tải và lỗi từ chối." },
];

const grouping = ["root", "lib", "client", "admin", "payloads", "tools", "scripts", "docs", ".github/workflows"];

function groupLabel(group: string) {
  return group === "root" ? "gốc dự án" : group;
}

function ext(path: string) {
  return path.split(".").pop() ?? "";
}

function FileIcon({ path, className }: { path: string; className?: string }) {
  const extension = ext(path);
  if (extension === "lua") return <FileCode2 size={13} className={className} />;
  if (extension === "json") return <FileJson size={13} className={className} />;
  if (["md", "txt", "example"].includes(extension) || path === ".env.example")
    return <FileText size={13} className={className} />;
  return <Terminal size={13} className={className} />;
}

function bytesLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function downloadZip() {
  const binary = atob(kitZipBase64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  saveBlob(new Blob([bytes], { type: "application/zip" }), kitZipName);
}

function downloadFile(file: KitFile) {
  const name = file.path === "README.md" ? "README.md" : file.path.replace(/\//g, "-");
  saveBlob(new Blob([file.code], { type: "text/plain;charset=utf-8" }), name);
}

export default function DeployKit() {
  const [activePath, setActivePath] = useState("client/loader.lua");

  const groups = useMemo(() => {
    const map = new Map<string, KitFile[]>();
    for (const file of kitFiles) {
      const directory = file.path.includes("/")
        ? file.path.split("/").slice(0, -1).join("/")
        : "root";
      if (!map.has(directory)) map.set(directory, []);
      map.get(directory)!.push(file);
    }
    return [...map.entries()].sort(
      ([a], [b]) => grouping.indexOf(a) - grouping.indexOf(b),
    );
  }, []);

  const active = kitFiles.find((file) => file.path === activePath) ?? kitFiles[0];
  const lines = useMemo(() => active.code.split("\n"), [active]);

  return (
    <section id="deploy" className="border-t border-line/80 bg-[#e9e5d7] py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div>
            <SectionLabel index="11">Deploy kit / Render + Lua</SectionLabel>
            <h2 className="mt-5 max-w-[760px] text-[clamp(2rem,4vw,3.4rem)] font-extrabold leading-[1.05] tracking-[-0.058em] text-forest">
              Code thật. Deploy thật.
              <br />
              <span className="text-coral">ZIP sẵn sàng.</span>
            </h2>
          </div>
          <div className="lg:pb-1">
            <p className="max-w-[430px] text-[13.5px] leading-[1.75] text-moss">
              API Node.js, admin panel, key băm SHA-256, rolling chunk, self-ping 5 phút và loader
              Lua — tất cả trong một gói tải xuống.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadZip}
                className="group inline-flex items-center gap-2 rounded-full bg-forest px-4 py-2.5 text-[12px] font-semibold text-cream shadow-[0_12px_26px_-18px_rgba(12,42,28,0.9)] transition-colors hover:bg-forest-deep"
              >
                <FileArchive size={14} />
                Tải toàn bộ .zip
                <span className="rounded-full bg-lime/15 px-1.5 py-0.5 font-mono text-[9px] text-lime">
                  {bytesLabel(kitZipBytes)}
                </span>
                <Download size={13} className="transition-transform group-hover:translate-y-0.5" />
              </button>
              <span className="mono-label inline-flex items-center gap-1.5 rounded-full border border-line bg-cream px-2.5 py-2 text-moss">
                v{kitVersion} · {kitFiles.length + 1} files
              </span>
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-3 lg:grid-cols-[1.06fr_0.94fr]">
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-[22px] border border-forest bg-forest-deep p-4 text-cream sm:p-5">
              <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-lime/10 blur-3xl" />
              <div className="relative">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-lime/25 bg-lime/10 text-lime">
                      <Terminal size={15} />
                    </span>
                    <div>
                      <p className="mono-label text-lime/65">local script · người dùng dán key</p>
                      <p className="mt-0.5 font-mono text-[9px] text-white/35">
                        /loader/bootstrap → verify → chunks
                      </p>
                    </div>
                  </div>
                  <CopyButton value={localSnippet} dark compact label="Chép" />
                </div>

                <pre className="mt-4 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#04120b] p-3.5 font-mono text-[10.5px] leading-[1.9] sm:text-[11px]">
                  <code>
                    <span className="text-[#789d88]">-- Người dùng chỉ cần dán key vào giữa [[ và ]]</span>
                    {"\n"}
                    <span className="text-[#d5e6da]">getgenv().HashLabKey = </span>
                    <span className="text-white/45">([[</span>{" "}
                    <span className="rounded bg-lime/10 px-1 text-lime">nhap-key-o-day</span>{" "}
                    <span className="text-white/45">]])</span>
                    <span className="text-[#d5e6da]">:gsub("%s+", "")</span>
                    {"\n"}
                    <span className="text-[#d5e6da]">loadstring(</span>
                    <span className="text-[#9fc7b0]">game:HttpGet</span>
                    <span className="text-white/45">(</span>
                    <span className="text-[#a9d3b8]">"https://your-service.onrender.com/loader/bootstrap"</span>
                    <span className="text-white/45">))()</span>
                  </code>
                </pre>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[9px] text-white/35">
                  <span className="inline-flex items-center gap-1.5">
                    <LockKeyhole size={10} className="text-lime/60" />
                    key chỉ nằm trong getgenv tạm thời
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck size={10} className="text-lime/60" />
                    không nhận toàn bộ payload
                  </span>
                </div>
                <p className="mt-3 rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[10px] leading-4 text-white/40">
                  Không có <span className="font-mono text-white/65">game:HttpGet</span>? Dùng{" "}
                  <span className="font-mono text-white/65">client/loader.lua</span> trong ZIP: đã hỗ
                  trợ http_request, syn.request, request và HttpService.
                </p>
              </div>
            </div>

            <div className="rounded-[22px] border border-line bg-cream p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="mono-label text-moss">Bốn bước từ repo đến key</p>
                <span className="font-mono text-[9px] text-moss/55">quickstart</span>
              </div>
              <div className="mt-3 space-y-2">
                {steps.map((step) => (
                  <div
                    key={step.number}
                    className="rounded-xl border border-line/80 bg-paper/60 px-3 py-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mono-label mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-forest text-[8px] text-lime">
                        {step.number}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11.5px] font-semibold text-forest">{step.title}</p>
                        <p className="mt-0.5 text-[10.5px] leading-4 text-moss">{step.body}</p>
                        <code className="mt-1.5 block truncate font-mono text-[9px] text-forest/60">
                          {step.command}
                        </code>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-[22px] border border-[#b9d483] bg-[#e6efd2] p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest text-lime">
                    <ShieldCheck size={15} />
                  </span>
                  <div>
                    <p className="mono-label text-forest/55">admin key / lưu đúng cách</p>
                    <p className="mt-0.5 text-[12.5px] font-semibold text-forest">
                      Không lưu key thô. Chỉ lưu SHA-256.
                    </p>
                  </div>
                </div>
                <span className="mono-label rounded-full bg-forest px-2 py-1 text-[8px] text-lime">
                  bắt buộc
                </span>
              </div>
              <div className="mt-3 rounded-lg border border-forest/10 bg-cream/70 p-2.5">
                <code className="block break-all font-mono text-[9.5px] leading-[1.7] text-forest/75">
                  ADMIN_KEY_SHA256 = 64_hex_chars
                  <br />
                  user key → sha256(KEY_PEPPER + key) → so sánh constant-time
                </code>
              </div>
              <p className="mt-2.5 text-[10.5px] leading-[1.65] text-forest/65">
                Admin đăng nhập bằng key thô qua HTTPS; server băm rồi so sánh. Token admin ký HMAC,
                hết hạn theo cấu hình. Rate limit 8 lần/5 phút, hỗ trợ IP allowlist.
              </p>
            </div>

            <div className="rounded-[22px] border border-line bg-cream p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="mono-label text-moss">Bên trong kit</p>
                <span className="font-mono text-[9px] text-moss/50">Node 20+ · Express 4</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {capabilities.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="rounded-xl border border-line/80 bg-paper/55 p-2.5 transition-colors hover:border-forest/25 hover:bg-paper"
                    >
                      <div className="flex items-center gap-1.5">
                        <Icon size={12} className="text-forest" />
                        <p className="text-[10.5px] font-semibold text-forest">{item.title}</p>
                      </div>
                      <p className="mt-1 text-[9.5px] leading-[1.55] text-moss">{item.body}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[22px] border border-line bg-cream p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="mono-label text-moss">Biến môi trường chính</p>
                <Server size={12} className="text-moss/60" />
              </div>
              <div className="mt-2.5 divide-y divide-line/70">
                {envVars.map((env) => (
                  <div key={env.name} className="flex items-center justify-between gap-3 py-1.5">
                    <code className="font-mono text-[9.5px] text-forest">{env.name}</code>
                    <span className="text-right text-[9px] text-moss">{env.note}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-2 sm:grid-cols-3">
          {[
            {
              icon: AlertTriangle,
              title: "Render Free có thể ngủ",
              body: "Self-ping trong process không đánh thức được process đang ngủ. Dùng thêm UptimeRobot hoặc scripts/keepalive.sh.",
            },
            {
              icon: HardDrive,
              title: "Filesystem ephemeral",
              body: "db.json và payload mất khi redeploy Render Free. Gắn Render Disk hoặc chuyển DB sang Supabase/Postgres.",
            },
            {
              icon: LockKeyhole,
              title: "Client không đáng tin",
              body: "HMAC salt và HWID đều có thể bị trích xuất. Giữ quyết định cấp quyền và logic cốt lõi trên server.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-xl border border-line bg-paper/60 px-3.5 py-3">
                <div className="flex items-center gap-1.5">
                  <Icon size={12} className="text-coral" />
                  <p className="text-[10.5px] font-semibold text-forest">{item.title}</p>
                </div>
                <p className="mt-1 text-[9.5px] leading-[1.6] text-moss">{item.body}</p>
              </div>
            );
          })}
        </div>

        <div id="deploy-files" className="mt-10 scroll-mt-24">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <SectionLabel index="12">Source browser / toàn bộ dự án</SectionLabel>
              <h3 className="mt-4 text-[clamp(1.6rem,3vw,2.35rem)] font-extrabold tracking-[-0.045em] text-forest">
                Xem trước. Tải riêng. Hoặc lấy cả ZIP.
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadZip}
                className="inline-flex items-center gap-1.5 rounded-full border border-forest/20 bg-forest px-3.5 py-2 text-[11px] font-semibold text-cream transition-colors hover:bg-forest-deep"
              >
                <Download size={12} />
                {kitZipName}
              </button>
              <span className="font-mono text-[9px] text-moss/55">
                {bytesLabel(kitZipBytes)} · {kitFiles.length + 1} files
              </span>
            </div>
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-[286px_1fr]">
            <div className="overflow-hidden rounded-2xl border border-line bg-cream">
              <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
                <span className="mono-label flex items-center gap-1.5 text-moss">
                  <Folder size={11} />
                  project root
                </span>
                <span className="font-mono text-[8.5px] text-moss/45">hashlab-anticrack/</span>
              </div>
              <div className="max-h-[420px] overflow-y-auto p-2">
                {groups.map(([group, entries]) => (
                  <div key={group} className="mb-2">
                    <div className="flex items-center gap-1.5 px-1.5 py-1">
                      <Folder size={11} className="text-moss/60" />
                      <span className="mono-label text-[9px] text-moss/70">{groupLabel(group)}</span>
                      <span className="ml-auto font-mono text-[8px] text-moss/40">{entries.length}</span>
                    </div>
                    <div className="space-y-0.5">
                      {entries.map((file) => {
                        const name = file.path.split("/").pop();
                        const selected = file.path === active.path;
                        return (
                          <button
                            key={file.path}
                            type="button"
                            onClick={() => setActivePath(file.path)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors",
                              selected
                                ? "bg-forest text-cream"
                                : "text-moss hover:bg-paper hover:text-forest",
                            )}
                            title={file.path}
                          >
                            <FileIcon
                              path={file.path}
                              className={selected ? "text-lime" : "text-moss/55"}
                            />
                            <span className="min-w-0 flex-1 truncate font-mono text-[10px]">
                              {name}
                            </span>
                            <span
                              className={cn(
                                "font-mono text-[8px]",
                                selected ? "text-white/30" : "text-moss/35",
                              )}
                            >
                              {bytesLabel(file.bytes).replace(" KB", "k")}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-line px-3 py-2.5">
                <button
                  type="button"
                  onClick={downloadZip}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-lime py-2 text-[10.5px] font-semibold text-forest transition-colors hover:bg-lime-strong"
                >
                  <FileArchive size={12} />
                  Tải ZIP · {bytesLabel(kitZipBytes)}
                </button>
              </div>
            </div>

            <div className="min-w-0 overflow-hidden rounded-2xl border border-forest/30 bg-forest-deep">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <FileIcon path={active.path} className="text-lime" />
                  <span className="font-mono text-[10px] text-white/65">{active.path}</span>
                  <span className="hidden rounded-full border border-white/10 px-1.5 py-0.5 font-mono text-[8px] uppercase text-white/30 sm:inline">
                    {active.language}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => downloadFile(active)}
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1.5 text-[9.5px] text-white/60 transition-colors hover:border-lime/40 hover:text-lime"
                  >
                    <Download size={10} />
                    Tải file
                  </button>
                  <CopyButton value={active.code} dark compact label="Chép" />
                </div>
              </div>
              <div className="max-h-[430px] overflow-auto px-2 py-2.5 sm:px-3">
                <pre className="min-w-full font-mono text-[9.5px] leading-[1.8] sm:text-[10px]">
                  {lines.map((line, index) => {
                    const trimmed = line.trimStart();
                    const isComment =
                      trimmed.startsWith("--") ||
                      trimmed.startsWith("//") ||
                      trimmed.startsWith("#") ||
                      trimmed.startsWith("<!--");
                    return (
                      <div key={index} className="flex rounded px-1.5 hover:bg-white/[0.035]">
                        <span className="w-7 shrink-0 select-none pr-2.5 text-right text-[8.5px] text-white/20 sm:w-8">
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-3.5 py-2">
                <span className="font-mono text-[8.5px] text-white/25">
                  {lines.length} dòng · {bytesLabel(active.bytes)} · UTF-8
                </span>
                <span className="flex items-center gap-1 font-mono text-[8.5px] text-lime/45">
                  <CheckCircle2 size={9} />
                  deploy-ready reference
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper/55 px-4 py-3">
          <p className="flex items-start gap-2 text-[10.5px] leading-5 text-moss">
            <Ban size={13} className="mt-0.5 shrink-0 text-coral" />
            Chỉ dùng cho hệ thống bạn sở hữu hoặc được cấp phép. Kit không bảo đảm chống crack tuyệt
            đối và không thay thế đánh giá bảo mật chuyên nghiệp.
          </p>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1 font-mono text-[9px] text-moss/55 sm:flex">
              <Trash2 size={10} />
              xoá key & payload ngay trong admin
            </span>
            <a
              href="#architecture"
              className="group inline-flex items-center gap-1 text-[10.5px] font-semibold text-forest"
            >
              Đọc giới hạn bảo mật
              <ArrowRight size={11} className="transition-transform group-hover:translate-x-0.5" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
