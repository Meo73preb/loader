"use strict";

/**
 * Trang HTML "rác" trả cho trình duyệt khi họ cố mở các URL loader.
 * Nội dung hoàn toàn ngẫu nhiên, không chứa code loader, salt hay manh mối
 * về payload thật. Mục đích: chặn xem source ở mức tình huống (casual).
 *
 * CẢNH BÁO: UA/header có thể bị giả. Đây không phải ranh giới bảo mật.
 */

const crypto = require("crypto");

const PALETTES = ["#7dd3fc", "#a3e635", "#f0abfc", "#fdba74", "#5eead4", "#93c5fd", "#fca5a5"];
const KINDS = ["segment", "shard", "pack", "unit", "blob", "frame", "block"];
const EXTS = ["bin", "dat", "arc", "pkg", "tmp", "idx"];
const STATES = ["ok", "queued", "stale", "synced", "miss"];
const LABELS = ["edge", "relay", "cache", "egress", "bridge", "mirror"];

function randomInt(min, max) {
  return crypto.randomInt(min, max + 1);
}

function pick(values) {
  return values[crypto.randomInt(0, values.length)];
}

function randomHex(length) {
  return crypto.randomBytes(Math.ceil(length / 2) + 2).toString("hex").slice(0, length);
}

function randomSize() {
  return `${(crypto.randomInt(40, 9800) / 10).toFixed(1)} ${pick(["KB", "MB"])}`;
}

function buildDecoyHtml() {
  const accent = pick(PALETTES);
  const node = `${pick(LABELS)}-${randomHex(4)}`;
  const region = pick(["sgp", "fra", "iad", "syd", "hnd", "lhr"]);
  const build = randomHex(10);
  const latency = randomInt(8, 240);
  const shards = randomInt(4, 64);
  const hitRate = (randomInt(880, 999) / 10).toFixed(1);

  const rows = Array.from({ length: randomInt(6, 10) }, () => ({
    name: `${pick(KINDS)}-${randomHex(6)}.${pick(EXTS)}`,
    size: randomSize(),
    state: pick(STATES),
    age: `${randomInt(1, 59)}m`,
  }));

  const logs = Array.from({ length: randomInt(9, 16) }, () => {
    const level = pick(["info", "info", "info", "warn", "debug"]);
    return {
      level,
      time: `${String(randomInt(0, 23)).padStart(2, "0")}:${String(randomInt(0, 59)).padStart(2, "0")}:${String(randomInt(0, 59)).padStart(2, "0")}`,
      text: pick([
        `evict key=kv/${randomHex(8)} rows=${randomInt(10, 900)}`,
        `refresh lease=${randomHex(6)} ttl=${randomInt(30, 300)}s`,
        `rebalance shard=${randomInt(0, shards)} peers=${randomInt(2, 12)}`,
        `probe upstream rtt=${randomInt(4, 180)}ms`,
        `compact range=${randomHex(4)}..${randomHex(4)}`,
        `snapshot seq=${randomInt(10000, 99999)} size=${randomSize()}`,
        `resync peer=${randomHex(6)} lag=${randomInt(0, 90)}ms`,
        `token bucket refill rate=${randomInt(20, 500)}/s`,
      ]),
    };
  });

  const dataJson = JSON.stringify({ logs, latency, shards, hitRate }).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex" />
<meta name="referrer" content="no-referrer" />
<title>${node} · ${region} · status</title>
<style>
  :root { color-scheme: dark; --accent: ${accent}; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #070b0f; color: #dbe5ee; font: 13px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  a { color: inherit; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 16px 22px; border-bottom: 1px solid #15202a; flex-wrap: wrap; }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; letter-spacing: -0.02em; }
  .mark { width: 26px; height: 26px; border-radius: 7px; border: 1px solid var(--accent); display: grid; place-items: center; color: var(--accent); font-size: 12px; }
  .pill { display: inline-flex; align-items: center; gap: 7px; border: 1px solid #1d2b36; border-radius: 999px; padding: 5px 10px; font: 10px/1.2 ui-monospace, Menlo, monospace; text-transform: uppercase; letter-spacing: 0.1em; color: #8fa3b5; }
  .dot { width: 6px; height: 6px; border-radius: 999px; background: var(--accent); animation: blink 1.6s ease-in-out infinite; }
  .wrap { max-width: 1020px; margin: 0 auto; padding: 26px 22px 48px; display: grid; gap: 14px; }
  .hero { border: 1px solid #16232d; border-radius: 16px; padding: 22px; background: radial-gradient(120% 130% at 92% 0%, rgba(255,255,255,0.055), transparent 58%), #0a1017; }
  .hero h1 { margin: 12px 0 8px; font-size: clamp(22px, 4vw, 34px); letter-spacing: -0.045em; line-height: 1.06; }
  .hero p { margin: 0; max-width: 620px; color: #8ea1b3; font-size: 12.5px; line-height: 1.7; }
  .hero code { font-family: ui-monospace, Menlo, monospace; font-size: 11px; background: #0f1820; border: 1px solid #1b2935; border-radius: 5px; padding: 1px 5px; color: var(--accent); }
  .grid { display: grid; gap: 12px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .grid.two { grid-template-columns: 1.25fr 1fr; }
  .card { border: 1px solid #16232d; border-radius: 14px; background: #0a1017; padding: 15px 16px; min-width: 0; }
  .card h2 { margin: 0 0 10px; font: 10px/1.2 ui-monospace, Menlo, monospace; letter-spacing: 0.12em; text-transform: uppercase; color: #6f8396; font-weight: 500; }
  .metric b { display: block; font-size: 23px; letter-spacing: -0.04em; line-height: 1.1; }
  .metric span { display: block; margin-top: 4px; font: 9.5px/1.4 ui-monospace, Menlo, monospace; color: #62788a; text-transform: uppercase; letter-spacing: 0.08em; }
  .bar { height: 5px; border-radius: 99px; background: #10202b; overflow: hidden; margin-top: 10px; }
  .bar i { display: block; height: 100%; width: ${randomInt(28, 94)}%; border-radius: 99px; background: linear-gradient(90deg, var(--accent), rgba(255,255,255,0.55)); animation: drift 4.5s ease-in-out infinite alternate; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  th { text-align: left; padding: 6px 8px; border-bottom: 1px solid #16232d; font: 9px/1.2 ui-monospace, Menlo, monospace; letter-spacing: 0.1em; text-transform: uppercase; color: #5f7688; font-weight: 500; }
  td { padding: 7px 8px; border-bottom: 1px solid #101b24; color: #b9c8d6; }
  tr:last-child td { border-bottom: 0; }
  .mono { font-family: ui-monospace, Menlo, monospace; font-size: 10.5px; }
  .state { display: inline-block; border: 1px solid #1c2a35; border-radius: 999px; padding: 1px 7px; font: 9px/1.6 ui-monospace, Menlo, monospace; text-transform: uppercase; letter-spacing: 0.06em; color: #8ea3b5; }
  .feed { margin: 0; padding: 0; list-style: none; font: 10.5px/1.85 ui-monospace, Menlo, monospace; height: 214px; overflow: hidden; }
  .feed li { display: flex; gap: 8px; color: #8ea1b3; }
  .feed .lv { color: #4e6477; min-width: 42px; }
  .feed .lv.warn { color: #e7b567; }
  .feed .lv.debug { color: #6ea3c9; }
  .foot { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding-top: 4px; color: #4f6477; font: 9.5px/1.6 ui-monospace, Menlo, monospace; }
  .toast { position: fixed; left: 50%; bottom: 24px; transform: translate(-50%, 12px); opacity: 0; pointer-events: none; background: #0d1720; border: 1px solid #22333f; color: #c8d6e2; border-radius: 10px; padding: 9px 14px; font-size: 11.5px; transition: 0.2s; z-index: 5; }
  .toast.on { opacity: 1; transform: translate(-50%, 0); }
  @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
  @keyframes drift { from { filter: saturate(0.8); } to { filter: saturate(1.25); } }
  @media (max-width: 820px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .grid.two { grid-template-columns: 1fr; } }
  @media (prefers-reduced-motion: reduce) { .dot, .bar i { animation: none; } }
</style>
</head>
<body>
  <header class="top">
    <div class="brand"><span class="mark">//</span> node<span style="color:#5c7184">/</span>${node}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <span class="pill"><span class="dot"></span>trạng thái tạm thời</span>
      <span class="pill">${region} · ${randomHex(4)}</span>
      <span class="pill">build ${build}</span>
    </div>
  </header>

  <main class="wrap">
    <section class="hero">
      <span class="pill">chế độ xem: trình duyệt</span>
      <h1>Nút biên đang đồng bộ.</h1>
      <p>Trang này là giao diện trạng thái tạm của một nút lưu trữ biên. Tài nguyên bạn yêu cầu không được hiển thị trong trình duyệt. Nếu bạn đang tích hợp bằng client, hãy dùng đúng endpoint và user-agent của client đó. Không có mã nguồn nào được trả về ở đây.</p>
      <p style="margin-top:10px"><code>${region}-${randomHex(3)}</code> · <code>${node}</code> · <code>ttl ${randomInt(15, 60)}s</code></p>
    </section>

    <section class="grid">
      <div class="card metric"><b>${latency} ms</b><span>p95 tới nút cha</span></div>
      <div class="card metric"><b>${shards}</b><span>shard đang phản hồi</span></div>
      <div class="card metric"><b>${hitRate}%</b><span>cache hit / 5 phút</span></div>
      <div class="card metric"><b>${randomInt(120, 980)}</b><span>phiên đang chờ</span></div>
    </section>

    <section class="grid two">
      <div class="card">
        <h2>artifact gần nhất</h2>
        <table>
          <thead><tr><th>khóa</th><th>kích thước</th><th>tuổi</th><th>trạng thái</th></tr></thead>
          <tbody>
            ${rows
              .map(
                (row) =>
                  `<tr><td class="mono">${row.name}</td><td class="mono">${row.size}</td><td class="mono">${row.age}</td><td><span class="state">${row.state}</span></td></tr>`,
              )
              .join("\n            ")}
          </tbody>
        </table>
        <div class="bar"><i></i></div>
      </div>
      <div class="card">
        <h2>nhật ký đồng bộ</h2>
        <ul class="feed" id="feed"></ul>
        <div class="bar"><i></i></div>
      </div>
    </section>

    <div class="foot">
      <span>nội dung không khả dụng trong trình duyệt</span>
      <span>${node}/${region}/${build}</span>
    </div>
  </main>

  <div class="toast" id="toast">Không có gì để xem ở đây.</div>

  <script>
    (function () {
      var DATA = ${dataJson};
      var feed = document.getElementById("feed");
      var toast = document.getElementById("toast");
      var timer = null;
      var lines = DATA.logs.slice();
      function line(log) {
        var li = document.createElement("li");
        var lv = document.createElement("span");
        lv.className = "lv " + log.level;
        lv.textContent = log.level;
        var tx = document.createElement("span");
        tx.textContent = log.time + "  " + log.text;
        li.appendChild(lv);
        li.appendChild(tx);
        return li;
      }
      function seed() {
        while (feed.children.length < 9 && lines.length) feed.appendChild(line(lines.shift()));
      }
      seed();
      setInterval(function () {
        if (!lines.length) return;
        feed.appendChild(line(lines.shift()));
        while (feed.children.length > 10) feed.removeChild(feed.firstChild);
      }, 1500);
      function tell() {
        toast.classList.add("on");
        clearTimeout(timer);
        timer = setTimeout(function () { toast.classList.remove("on"); }, 1700);
      }
      document.addEventListener("contextmenu", function (e) { e.preventDefault(); tell(); });
      document.addEventListener("keydown", function (e) {
        var k = (e.key || "").toLowerCase();
        if (k === "f12" || (e.ctrlKey && e.shiftKey && (k === "i" || k === "j" || k === "c")) || (e.ctrlKey && (k === "u" || k === "s"))) {
          e.preventDefault();
          tell();
        }
      });
      document.addEventListener("dragstart", function (e) { e.preventDefault(); });
    })();
  </script>
</body>
</html>`;
}

module.exports = { buildDecoyHtml };
