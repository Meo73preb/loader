import { useState } from "react";
import {
  AlertTriangle,
  Cable,
  Code2,
  EyeOff,
  GitBranch,
  KeyRound,
  Radio,
  Server,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { SectionLabel } from "./ui";
import { cn } from "../utils/cn";

const attacks = [
  {
    icon: GitBranch,
    title: "Patching nhánh kiểm tra",
    description:
      "Hacker dùng IDA Pro hoặc x64dbg tìm đúng câu lệnh so sánh hash, rồi đổi thành “luôn đúng” bằng JMP hoặc NOP.",
    tag: "logic jump",
  },
  {
    icon: KeyRound,
    title: "Lộ salt trong client",
    description:
      "Kiểm tra offline buộc secret phải nằm trong tệp cài đặt. Dịch ngược nó là đủ để viết keygen tạo key giả.",
    tag: "offline keygen",
  },
  {
    icon: Cable,
    title: "Hooking bộ nhớ",
    description:
      "Can thiệp RAM để hàm xác thực luôn trả về giá trị hợp lệ, bất kể tệp gốc đã bị chỉnh sửa.",
    tag: "runtime bypass",
  },
];

const layers = [
  {
    id: "server",
    number: "01",
    name: "Máy chủ giữ bí mật",
    subtitle: "Server authority",
    icon: Server,
    level: "Bắt buộc",
    heading: "Đừng gửi bí mật xuống client.",
    description:
      "Quyết định cuối cùng phải nằm ngoài tầm với của người dùng. Client chỉ gửi ngữ cảnh cần thiết và nhận kết quả đã được xác thực.",
    items: [
      "Xác thực online, kiểm tra key trong database",
      "Cấu hình secret qua biến môi trường (env)",
      "Dùng chữ ký bất đối xứng RSA / ECDSA",
      "Ưu tiên trả kết quả thay vì toàn bộ logic",
    ],
    example: "POST /verify  →  { ok, expiresAt, signedChunk }",
  },
  {
    id: "transport",
    number: "02",
    name: "Kênh truyền có xác thực",
    subtitle: "Signed transport",
    icon: Radio,
    level: "Bắt buộc",
    heading: "Mỗi gói tin chỉ có một lần sống.",
    description:
      "Chống nghe lén, sửa gói tin và phát lại. Mỗi phản hồi cần gắn với phiên hiện tại, thời gian và một nonce chưa từng dùng.",
    items: [
      "TLS bắt buộc; cân nhắc SSL pinning",
      "Nonce + timestamp ngắn hạn, chống replay",
      "SHA-256 / HMAC ký từng phản hồi",
      "Livekeep handshake để local checker phối hợp",
    ],
    example: "usedNonces.has(nonce) ? reject(403) : accept(sig)",
  },
  {
    id: "client",
    number: "03",
    name: "Client khó đọc hiểu",
    subtitle: "Reduce exposure",
    icon: EyeOff,
    level: "Giảm tốc",
    heading: "Làm khó, nhưng đừng ảo tưởng.",
    description:
      "Obfuscation, chunk streaming và môi trường cô lập làm tăng chi phí tấn công. Không lớp nào trong số này biến client thành nơi an toàn tuyệt đối.",
    items: [
      "Obfuscation để tăng thời gian đọc hiểu",
      "Chia nhỏ chunk, giữ trạng thái trong protected env",
      "Anti-hook cơ bản cho loadstring / http_request",
      "Luôn giả định client có thể bị kiểm soát",
    ],
    example: "getmetatable(env) === 'Locked_Env_Metatable'",
  },
];

const rows = [
  {
    method: "Gửi toàn bộ payload.lua",
    sees: "Toàn bộ logic sau khi deobfuscate",
    protection: "Thấp — trung bình",
    tone: "low",
  },
  {
    method: "Stream từng đoạn + dead code",
    sees: "Các mảnh rời rạc, trạng thái bị khoá",
    protection: "Khá",
    tone: "medium",
  },
  {
    method: "Logic chạy trên server",
    sees: "Input / output và giao diện",
    protection: "Cao nhất",
    tone: "high",
  },
];

export default function DefenseStack() {
  const [activeId, setActiveId] = useState("server");
  const active = layers.find((layer) => layer.id === activeId) ?? layers[0];
  const ActiveIcon = active.icon;

  return (
    <section id="architecture" className="border-y border-line/80 bg-[#ebe7d9] py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-10">
        <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
          <div>
            <SectionLabel index="06">Anti-crack / giới hạn thực tế</SectionLabel>
            <h2 className="mt-5 text-[clamp(2rem,4.2vw,3.65rem)] font-extrabold leading-[1.04] tracking-[-0.06em] text-forest">
              SHA-256 không phải
              <br />
              <span className="text-coral">áo giáp.</span>
            </h2>
          </div>
          <div className="lg:pb-1">
            <p className="max-w-[440px] text-[14px] leading-[1.8] text-moss">
              Hacker không cố “giải mã” ngược chuỗi băm. Họ tấn công vào cách phần mềm xử lý kết quả
              của nó: nhánh kiểm tra, secret trong client và bộ nhớ lúc chạy.
            </p>
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-coral/25 bg-coral/[0.06] px-3 py-1.5 text-[10.5px] font-medium text-[#9b432c]">
              <AlertTriangle size={12} />
              Nếu attacker kiểm soát máy, họ kiểm soát client.
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-3 md:grid-cols-3">
          {attacks.map((attack) => {
            const Icon = attack.icon;
            return (
              <article
                key={attack.title}
                className="rounded-2xl border border-line bg-paper/70 p-5 transition-colors hover:border-coral/30 hover:bg-paper"
              >
                <div className="flex items-start justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-coral/20 bg-coral/[0.07] text-coral">
                    <Icon size={16} strokeWidth={1.9} />
                  </span>
                  <span className="mono-label text-moss/45">{attack.tag}</span>
                </div>
                <h3 className="mt-4 text-[14px] font-bold tracking-[-0.02em] text-forest">
                  {attack.title}
                </h3>
                <p className="mt-2 text-[12px] leading-[1.7] text-moss">{attack.description}</p>
              </article>
            );
          })}
        </div>

        <div className="mt-12">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <SectionLabel index="07">Defense in depth</SectionLabel>
              <h3 className="mt-4 text-[clamp(1.6rem,3vw,2.4rem)] font-extrabold tracking-[-0.045em] text-forest">
                Ba lớp, một nguyên tắc.
              </h3>
            </div>
            <p className="font-mono text-[10px] text-moss">
              “Never trust the client.” — nguyên tắc số 0
            </p>
          </div>

          <div className="mt-6 grid gap-3 lg:grid-cols-[330px_1fr]">
            <div className="flex flex-col gap-2" role="tablist" aria-label="Các lớp phòng thủ">
              {layers.map((layer) => {
                const Icon = layer.icon;
                const selected = layer.id === activeId;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`layer-${layer.id}`}
                    onClick={() => setActiveId(layer.id)}
                    className={cn(
                      "group flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all",
                      selected
                        ? "border-forest bg-forest text-cream shadow-[0_14px_30px_-24px_rgba(12,42,28,0.9)]"
                        : "border-line bg-paper/65 text-forest hover:border-forest/25 hover:bg-paper",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                        selected
                          ? "border-lime/25 bg-lime/10 text-lime"
                          : "border-line bg-cream text-moss",
                      )}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            "font-mono text-[9px]",
                            selected ? "text-lime/55" : "text-moss/50",
                          )}
                        >
                          /{layer.number}
                        </span>
                        <span className="text-[12.5px] font-semibold">{layer.name}</span>
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 block font-mono text-[9px]",
                          selected ? "text-white/40" : "text-moss/60",
                        )}
                      >
                        {layer.subtitle}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "hidden rounded-full px-2 py-1 font-mono text-[8px] sm:block",
                        selected
                          ? "bg-lime/10 text-lime/80"
                          : "border border-line bg-cream text-moss/65",
                      )}
                    >
                      {layer.level}
                    </span>
                  </button>
                );
              })}

              <div className="mt-1 rounded-2xl border border-line bg-[#e2eed0] p-3.5">
                <div className="flex items-center gap-2 text-forest">
                  <ShieldCheck size={14} />
                  <span className="mono-label">nguyên tắc vàng</span>
                </div>
                <p className="mt-2 text-[11.5px] leading-[1.6] text-forest/70">
                  Nếu secret phải tồn tại trong client, nó không còn là secret. Hãy chuyển quyết
                  định quan trọng lên server.
                </p>
              </div>
            </div>

            <div
              id={`layer-${active.id}`}
              role="tabpanel"
              className="relative overflow-hidden rounded-[24px] border border-forest/20 bg-forest p-5 text-cream sm:p-7"
            >
              <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-lime/10 blur-3xl" />
              <div className="dot-grid-light pointer-events-none absolute inset-y-0 right-0 w-48 opacity-[0.13]" />
              <div className="relative">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-lime/25 bg-lime/10 text-lime">
                      <ActiveIcon size={18} strokeWidth={1.8} />
                    </span>
                    <div>
                      <p className="mono-label text-lime/65">
                        layer / {active.number} · {active.subtitle}
                      </p>
                      <h4 className="mt-1 text-[16px] font-semibold text-white">{active.heading}</h4>
                    </div>
                  </div>
                  <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[8px] text-white/45 sm:block">
                    defense stack
                  </span>
                </div>

                <p className="mt-4 max-w-[640px] text-[12.5px] leading-[1.75] text-white/50">
                  {active.description}
                </p>

                <div className="mt-5 grid gap-2 sm:grid-cols-2">
                  {active.items.map((item, index) => (
                    <div
                      key={item}
                      className="flex items-start gap-2.5 rounded-lg border border-white/[0.07] bg-white/[0.035] px-3 py-2.5"
                    >
                      <span className="mt-0.5 font-mono text-[9px] text-lime/55">0{index + 1}</span>
                      <span className="text-[11.5px] leading-[1.5] text-white/65">{item}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-start gap-2.5 overflow-x-auto rounded-xl border border-white/[0.08] bg-forest-deep/80 px-3.5 py-3">
                  <Terminal size={13} className="mt-0.5 shrink-0 text-lime/70" />
                  <code className="whitespace-nowrap font-mono text-[10px] text-lime/80">
                    {active.example}
                  </code>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <SectionLabel index="08">So sánh mức độ phơi bày</SectionLabel>
              <h3 className="mt-4 text-[clamp(1.6rem,3vw,2.35rem)] font-extrabold tracking-[-0.045em] text-forest">
                Kẻ tấn công thực sự lấy được gì?
              </h3>
            </div>
            <p className="font-mono text-[9px] text-moss/60">bảo vệ “chất xám”, không chỉ chuỗi băm</p>
          </div>

          <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-paper/75">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-[#e5e0d1]">
                    <th scope="col" className="mono-label px-4 py-3 text-moss">
                      cách triển khai
                    </th>
                    <th scope="col" className="mono-label px-4 py-3 text-moss">
                      kẻ tấn công thấy gì
                    </th>
                    <th scope="col" className="mono-label px-4 py-3 text-right text-moss">
                      chất xám
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr
                      key={row.method}
                      className={cn(
                        "border-b border-line/70 last:border-b-0",
                        row.tone === "high" ? "bg-[#e6efd1]" : "bg-transparent",
                      )}
                    >
                      <td className="px-4 py-4">
                        <span className="flex items-center gap-2.5">
                          <span className="font-mono text-[9px] text-moss/45">0{index + 1}</span>
                          <span className="text-[12px] font-semibold text-forest">{row.method}</span>
                        </span>
                      </td>
                      <td className="px-4 py-4 text-[11.5px] text-moss">{row.sees}</td>
                      <td className="px-4 py-4 text-right">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[9px]",
                            row.tone === "high"
                              ? "bg-forest text-lime"
                              : row.tone === "medium"
                                ? "border border-forest/20 bg-cream text-forest"
                                : "border border-coral/25 bg-coral/[0.07] text-coral",
                          )}
                        >
                          {row.tone === "high" && <ShieldCheck size={10} />}
                          {row.protection}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="mt-3 flex items-start gap-2 text-[10.5px] leading-5 text-moss/70">
            <Code2 size={12} className="mt-0.5 shrink-0" />
            <span>
              Obfuscation làm chậm việc đọc hiểu, không biến code client thành bí mật. Muốn giữ
              thuật toán, hãy giữ nó trên server.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
