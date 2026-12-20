const $ = (selector) => document.querySelector(selector);
    const TOKEN_KEY = "hashlab_admin_token";
    let token = sessionStorage.getItem(TOKEN_KEY) || "";
    let filesCache = [];

    function toast(message) {
      const element = $("#toast");
      element.textContent = message;
      element.classList.add("show");
      clearTimeout(window.__toastTimer);
      window.__toastTimer = setTimeout(() => element.classList.remove("show"), 2600);
    }

    async function api(path, options = {}) {
      const headers = Object.assign({}, options.headers || {});
      if (token) headers.Authorization = "Bearer " + token;
      if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
      const response = await fetch("/admin/api" + path, { ...options, headers });
      let data = null;
      try { data = await response.json(); } catch {}
      if (response.status === 401) { logout(); throw new Error("Phiên admin đã hết hạn."); }
      if (!response.ok) throw new Error((data && data.error) || "HTTP " + response.status);
      return data;
    }

    function showDashboard() {
      $("#loginView").style.display = "none";
      $("#dashboard").style.display = "block";
      loadAll();
    }

    function logout() {
      token = "";
      sessionStorage.removeItem(TOKEN_KEY);
      $("#dashboard").style.display = "none";
      $("#loginView").style.display = "block";
    }

    $("#loginForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const errorBox = $("#loginError");
      errorBox.classList.remove("show");
      try {
        const response = await fetch("/admin/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ adminKey: $("#adminKey").value }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Đăng nhập thất bại");
        token = data.token;
        sessionStorage.setItem(TOKEN_KEY, token);
        $("#adminKey").value = "";
        showDashboard();
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.classList.add("show");
      }
    });

    $("#closeViewDialog").addEventListener("click", () => $("#viewDialog").close());

    $("#logoutBtn").addEventListener("click", logout);
    $("#refreshBtn").addEventListener("click", () => loadAll());

    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((item) => item.classList.remove("active"));
        document.querySelectorAll(".panel").forEach((panel) => panel.classList.remove("active"));
        tab.classList.add("active");
        $("#panel-" + tab.dataset.tab).classList.add("active");
      });
    });

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
      }[character]));
    }

    async function loadStats() {
      const data = await api("/stats");
      $("#statKeys").textContent = data.stats.keys.active;
      $("#statBanned").textContent = data.stats.keys.banned;
      $("#statFiles").textContent = data.stats.files;
      $("#statDefault").textContent = data.stats.defaultFile;
      $("#serverInfo").textContent = "License control · " + data.stats.keys.total + " keys · default: " + data.stats.defaultFile;
    }

    function statusBadge(record) {
      if (record.banned) return '<span class="badge bad">Đã ban</span>';
      if (record.expiresAt && Date.now() > new Date(record.expiresAt).getTime()) return '<span class="badge bad">Hết hạn</span>';
      return '<span class="badge ok">Hoạt động</span>';
    }

    async function loadKeys() {
      const data = await api("/keys");
      const rows = data.keys.map((record) => `
        <tr>
          <td><div style="font-weight:600">${escapeHtml(record.label)}</div>
              <div class="key-hint">${escapeHtml(record.hint)}</div>
              <div class="muted mono" style="font-size:9px">${escapeHtml(record.id)}</div></td>
          <td><div>${record.devices}/${record.maxDevices}</div>
              <div class="muted">${record.lastUsedAt ? new Date(record.lastUsedAt).toLocaleString("vi-VN") : "chưa dùng"}</div></td>
          <td>${statusBadge(record)}</td>
          <td>${record.uses || 0}</td>
          <td style="white-space:nowrap">
            <button class="btn btn-ghost btn-sm" data-action="ban" data-id="${record.id}" data-banned="${record.banned ? "0" : "1"}">${record.banned ? "Mở khoá" : "Ban"}</button>
            <button class="btn btn-ghost btn-sm" data-action="reset" data-id="${record.id}" title="Xoá toàn bộ thiết bị đã đăng ký">Reset</button>
            <button class="btn btn-danger btn-sm" data-action="delete" data-id="${record.id}">Xoá</button>
          </td>
        </tr>`);
      $("#keyRows").innerHTML = rows.join("") || '<tr><td colspan="5" class="muted">Chưa có key. Tạo key đầu tiên ở cột bên phải.</td></tr>';
    }

    $("#keyRows").addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const id = button.dataset.id;
      try {
        if (button.dataset.action === "ban") {
          await api("/keys/" + id, { method: "PATCH", body: JSON.stringify({ banned: button.dataset.banned === "1" }) });
          toast(button.dataset.banned === "1" ? "Đã ban key." : "Đã mở khoá key.");
        }
        if (button.dataset.action === "reset") {
          if (!confirm("Xoá toàn bộ thiết bị của key này?")) return;
          await api("/keys/" + id + "/reset-devices", { method: "POST" });
          toast("Đã reset thiết bị.");
        }
        if (button.dataset.action === "delete") {
          if (!confirm("Xoá vĩnh viễn key này?")) return;
          await api("/keys/" + id, { method: "DELETE" });
          toast("Đã xoá key.");
        }
        await Promise.all([loadKeys(), loadStats()]);
      } catch (error) { toast(error.message); }
    });

    $("#keyForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const notice = $("#newKeyNotice");
      try {
        const data = await api("/keys", {
          method: "POST",
          body: JSON.stringify({
            label: $("#keyLabel").value,
            key: $("#keyValue").value,
            maxDevices: Number($("#keyDevices").value || 1),
            days: Number($("#keyDays").value || 0),
          }),
        });
        notice.textContent = "KEY MỚI (chỉ hiện một lần): " + data.plaintext;
        notice.classList.add("show");
        $("#keyLabel").value = "";
        $("#keyValue").value = "";
        await Promise.all([loadKeys(), loadStats()]);
        try { await navigator.clipboard.writeText(data.plaintext); toast("Đã tạo key và sao chép."); }
        catch { toast("Đã tạo key. Hãy sao chép ngay."); }
      } catch (error) { toast(error.message); }
    });

    function renderPlan(plan) {
      const box = $("#chunkReport");
      if (!plan) { box.classList.remove("show"); box.innerHTML = ""; return; }
      const modeLabel = {
        markers: "chia theo marker --@@CHUNK",
        auto: "tự tách tại ranh giới khối lệnh",
        single: "gửi trọn 1 chunk (an toàn)",
        empty: "rỗng",
      }[plan.mode] || plan.mode;
      const pills = (plan.chunks || []).map((chunk) =>
        '<span class="chunkpill">' + chunk.percent + "% · " + chunk.lines + " dòng</span>").join("");
      const warnings = (plan.warnings || []).length
        ? "<ul><li>" + plan.warnings.map(escapeHtml).join("</li><li>") + "</li></ul>" : "";
      box.innerHTML =
        "<h3>" + (plan.chunkCount || 0) + " chunk · " + escapeHtml(modeLabel) + "</h3>" +
        '<div class="muted">' + (plan.balanced ? "Cân bằng khối/ngoặc: OK" : "⚠ Chưa chắc cân bằng — kiểm tra lại end/until hoặc chạy thử loader") + "</div>" +
        "<div>" + pills + "</div>" + warnings;
      box.classList.add("show");
    }

    $("#analyzeBtn").addEventListener("click", async () => {
      try {
        const data = await api("/files/analyze", {
          method: "POST",
          body: JSON.stringify({ name: $("#fileName").value, content: $("#fileContent").value }),
        });
        renderPlan(data.plan);
        toast("Đã phân tích chunk.");
      } catch (error) { toast(error.message); }
    });

    async function loadFiles() {
      const data = await api("/files");
      filesCache = data.files;
      $("#fileList").innerHTML = data.files.map((file) => `
        <div class="file">
          <div>
            <div class="file-name">${escapeHtml(file.name)}.lua
              ${file.isDefault ? '<span class="badge def">mặc định</span>' : ""}</div>
            <div class="file-meta">${file.size} B · ${escapeHtml(file.sha256.slice(0, 16))}… · ${new Date(file.updatedAt).toLocaleString("vi-VN")}</div>
            <div class="file-meta">${file.chunkCount || 0} chunk · ${escapeHtml(file.chunkMode || "—")}${file.balanced ? "" : " · ⚠ chưa chắc cân bằng"}${file.planWarnings ? " · " + file.planWarnings + " cảnh báo" : ""}</div>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            <button class="btn btn-ghost btn-sm" data-file-action="view" data-name="${file.name}">Xem</button>
            ${file.isDefault ? "" : `<button class="btn btn-ghost btn-sm" data-file-action="default" data-name="${file.name}">Mặc định</button>`}
            ${file.name === "example" ? "" : `<button class="btn btn-danger btn-sm" data-file-action="delete" data-name="${file.name}">Xoá</button>`}
          </div>
        </div>`).join("") || '<p class="muted">Chưa có file payload.</p>';
    }

    $("#fileList").addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-file-action]");
      if (!button) return;
      const name = button.dataset.name;
      try {
        if (button.dataset.fileAction === "view") {
          const data = await api("/files/" + encodeURIComponent(name));
          $("#viewTitle").textContent = name + ".lua";
          $("#viewBody").textContent = data.content;
          $("#viewDialog").showModal();
        }
        if (button.dataset.fileAction === "default") {
          await api("/files/" + encodeURIComponent(name) + "/default", { method: "POST" });
          toast("Đã đặt file mặc định.");
          await loadFiles();
        }
        if (button.dataset.fileAction === "delete") {
          if (!confirm("Xoá payload " + name + ".lua?")) return;
          await api("/files/" + encodeURIComponent(name), { method: "DELETE" });
          toast("Đã xoá payload.");
          await loadFiles();
        }
      } catch (error) { toast(error.message); }
    });

    $("#filePicker").addEventListener("change", (event) => {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $("#fileContent").value = String(reader.result || "");
        if (!$("#fileName").value) $("#fileName").value = file.name.replace(/\.lua$/i, "");
      };
      reader.readAsText(file);
    });

    $("#fileForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const notice = $("#fileNotice");
      notice.classList.remove("show");
      try {
        const data = await api("/files", {
          method: "POST",
          body: JSON.stringify({ name: $("#fileName").value, content: $("#fileContent").value }),
        });
        notice.textContent = "Đã lưu " + data.file.name + ".lua · SHA-256 " + data.file.sha256;
        notice.style.background = "#eaf3d5";
        notice.style.borderColor = "#c7dc9f";
        notice.style.color = "#41621f";
        notice.classList.add("show");
        renderPlan(data.plan);
        await Promise.all([loadFiles(), loadStats()]);
        toast("Đã upload payload.");
      } catch (error) {
        notice.textContent = error.message;
        notice.style.background = "#f8e9e3";
        notice.style.borderColor = "#f2c8bd";
        notice.style.color = "#8e3a21";
        notice.classList.add("show");
      }
    });

    async function loadAudit() {
      const data = await api("/audit");
      $("#auditList").innerHTML = data.audit.map((entry) => `
        <div class="audit-row">
          <span class="audit-time">${new Date(entry.at).toLocaleString("vi-VN")}</span>
          <span class="audit-action">${escapeHtml(entry.action)}</span>
          <span class="muted" style="flex:1">${escapeHtml(entry.detail)}</span>
          <span class="mono" style="color:var(--moss);font-size:9px">${escapeHtml(entry.actor)}</span>
        </div>`).join("") || '<p class="muted">Chưa có sự kiện.</p>';
    }

    async function loadAll() {
      try {
        await api("/session");
        await Promise.all([loadStats(), loadKeys(), loadFiles(), loadAudit()]);
      } catch (error) {
        console.error(error);
        if (token) toast(error.message);
      }
    }

    if (token) {
      api("/session").then(showDashboard).catch(() => logout());
    }
