const devices = new Map();
const seen = new Map();
const eventLogs = new Map();
const OFFLINE_MS = 10000;
let people = [];
let defaults = {
  hr_min: 45,
  hr_max: 120,
  temp_min: 28,
  temp_max: 38.5,
  breath_min: 8,
  breath_max: 28,
  verify_count: 5,
  verify_sec: 10,
  line_repeat_sec: 60,
  enabled: 1,
  hr_offset: 0,
  temp_offset: 0,
  breath_offset: 0,
  radar_min_cm: 1,
  heat_span_min: 2,
  hot_cut: 30,
  hot_min: 20,
};
let selectedId = null;
let addModal;
let calModal;
let qrModal;
const notes = JSON.parse(localStorage.getItem("qh-notes") || "{}");

function escapeText(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");
}

function safeId(id) {
  const v = String(id || "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{1,31}$/.test(v) ? v : "";
}

function toggleTheme() {
  const html = document.documentElement;
  const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
  html.setAttribute("data-theme", next);
  localStorage.setItem("qh-theme", next);
}

(function initTheme() {
  const saved = localStorage.getItem("qh-theme");
  if (saved) {
    document.documentElement.setAttribute("data-theme", saved);
  }
})();

function thaiTime(ms) {
  return new Date(ms || Date.now()).toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "numeric",
    month: "short",
  });
}

function namesForBed(id) {
  return people
    .filter((row) => safeId(row.bed_id) === id && row.status !== "pending")
    .map((row) => row.display_name || row.user_id || "ผู้ใช้ไลน์");
}

function pushEvent(id, text) {
  const bed = safeId(id);
  if (!bed) {
    return;
  }
  const list = eventLogs.get(bed) || [];
  list.unshift({
    at: Date.now(),
    text: String(text || "").trim(),
    names: namesForBed(bed),
  });
  eventLogs.set(bed, list.slice(0, 40));
  if (selectedId === bed) {
    renderEventLog();
  }
}

let currentBedLogs = [];

async function fetchBedLogs(id) {
  if (!id) return;
  try {
    const res = await fetch("/admin/api/bed/logs?bed_id=" + encodeURIComponent(id));
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok && Array.isArray(data.logs)) {
      currentBedLogs = data.logs;
      renderBedLogs();
    }
  } catch (err) {
    console.error("fetchBedLogs error:", err);
  }
}

function renderBedLogs() {
  const box = document.getElementById("event-log-list");
  const empty = document.getElementById("event-log-empty");
  if (!box) return;

  if (!currentBedLogs || !currentBedLogs.length) {
    box.innerHTML = "";
    if (empty) empty.hidden = false;
    return;
  }
  if (empty) empty.hidden = true;

  box.innerHTML = currentBedLogs.map((item) => {
    const timeStr = thaiTime(item.at);
    const names = (item.names || []).map((n) => `<span class="badge bg-light text-dark border me-1">${escapeText(n)}</span>`).join("");

    if (item.type === "alert_event") {
      const isOngoing = item.status === "alerting";
      const cls = isOngoing ? "event-item event-alert" : "event-item event-resolved";
      const badge = isOngoing
        ? `<span class="badge bg-danger me-2">🚨 กำลังแจ้งเตือน (ยังไม่ Resolved)</span>`
        : `<span class="badge bg-success me-2">✅ ฟื้นตัวแล้ว (Resolved)</span>`;
      const detail = isOngoing
        ? `<strong>หลุดเกณฑ์:</strong> ${escapeText(item.reasons || "สัญญาณชีพผิดปกติ")} | ค่าสูงสุด: ❤️ ${item.peak_hr != null ? item.peak_hr + " BPM" : "—"}, 🫁 ${item.peak_br != null ? item.peak_br : "—"}, 🌡️ ${item.peak_temp != null ? item.peak_temp + "°C" : "—"}`
        : `ฟื้นตัวกลับสู่ปกติเมื่อ ${escapeText(thaiTime(item.resolved_at))}`;

      return `<div class="${cls}">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <div>${badge}<span class="event-time">${escapeText(timeStr)}</span></div>
          <div class="small">${names || '<span class="text-muted">ไม่มีผู้รับไลน์</span>'}</div>
        </div>
        <div class="event-msg">${detail}</div>
      </div>`;
    }

    // minute_vitals
    const isAlert = item.status === "alerting";
    const cls = isAlert ? "event-item event-alert" : "event-item event-minute";
    const badge = isAlert
      ? `<span class="badge bg-danger me-2">🚨 บันทึก 1 นาที (ผิดปกติ)</span>`
      : `<span class="badge bg-secondary me-2">🟢 บันทึก 1 นาที</span>`;

    const vitalsStr = `❤️ ${item.hr != null ? Math.round(item.hr) + " BPM" : "—"} | 🫁 ${item.br != null ? Math.round(item.br) + " ครั้ง/น." : "—"} | 🌡️ ${item.temp != null ? item.temp.toFixed(1) + "°C" : "—"} | ${item.presence ? "🛌 มีคนนอน" : "🛏️ เตียงว่าง"}`;
    const extra = isAlert
      ? `<div class="text-danger small mt-1 fw-bold">⚠️ ค่าหลุดเกณฑ์ต่อเนื่อง (สถานะสีแดงจนกว่าจะ Resolved)</div>`
      : "";

    return `<div class="${cls}">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <div>${badge}<span class="event-time">${escapeText(timeStr)}</span></div>
        <div class="small">${names}</div>
      </div>
      <div class="event-msg">${vitalsStr}${extra}</div>
    </div>`;
  }).join("");
}

function renderEventLog() {
  if (selectedId) {
    fetchBedLogs(selectedId);
  } else {
    renderBedLogs();
  }
}

function displayName(id) {
  return String(id || "").replace(/^bed-/i, "เตียง ");
}

function setConnection(text, cls) {
  const badge = document.getElementById("connectionBadge");
  if (!badge) {
    return;
  }
  badge.className = "connection-badge" + (cls ? " " + cls : "");
  const label = badge.querySelector(".conn-label");
  if (label) {
    label.textContent = text;
  }
}

function showAlertBar(text) {
  const bar = document.getElementById("alertBar");
  if (!bar) {
    return;
  }
  if (!text) {
    bar.hidden = true;
    bar.textContent = "";
    return;
  }
  bar.hidden = false;
  bar.textContent = text;
}

function ago(ms) {
  if (!ms) {
    return "รอค่าจากเครื่อง";
  }
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 3) {
    return "เมื่อกี้";
  }
  if (s < 60) {
    return s + " วินาทีที่แล้ว";
  }
  return Math.floor(s / 60) + " นาทีที่แล้ว";
}

function parseVitals(data, deviceId) {
  if (Array.isArray(data)) {
    return {
      device_id: deviceId,
      presence: data[0],
      distance_cm: data[1],
      heart_rate: data[2],
      breath_rate: data[3],
      valid: data[4],
      mlx_ok: data[5],
      t_min: data[6],
      t_max: data[7],
      t_avg: data[8],
      t_roi: data[9],
      hot_n: data[10],
      heat_span: data[11],
    };
  }
  return data;
}

function outOfRange(dev, key, value) {
  if (value == null || Number.isNaN(Number(value))) {
    return false;
  }
  const cfg = dev.cfg;
  if (key === "hr") {
    return value < cfg.hr_min || value > cfg.hr_max;
  }
  if (key === "temp") {
    return value < cfg.temp_min || value > cfg.temp_max;
  }
  if (key === "br") {
    return value < cfg.breath_min || value > cfg.breath_max;
  }
  return false;
}

function isOffline(dev) {
  if (!dev) {
    return true;
  }
  if (dev.mqttStatus === "offline") {
    return true;
  }
  if (!dev.lastMs) {
    return true;
  }
  return Date.now() - dev.lastMs > OFFLINE_MS;
}

function statusInfo(dev) {
  if (isOffline(dev)) {
    return { text: "ไม่มีสัญญาณ", badge: "badge-offline", icon: "bi-wifi-off" };
  }
  if (dev.state === "ALERTING") {
    return { text: "แจ้งเตือน", badge: "badge-warning", icon: "bi-exclamation-triangle-fill" };
  }
  if (dev.state === "PENDING") {
    return { text: "กำลังตรวจ", badge: "badge-pending", icon: "bi-hourglass-split" };
  }
  const v = dev.vitals;
  if (v.presence === 0) {
    return { text: "ว่าง", badge: "badge-empty", icon: "bi-person-x" };
  }
  if (v.mlx_ok && v.t_roi != null && outOfRange(dev, "temp", Number(v.t_roi))) {
    return { text: "ร้อนเกิน", badge: "badge-warning", icon: "bi-thermometer-high" };
  }
  return { text: "ปกติ", badge: "badge-normal", icon: "bi-check-circle-fill" };
}

function cardHtml(id) {
  const name = displayName(id);
  const note = notes[id] ? `<i class="bi bi-geo-alt me-1"></i>${notes[id]} · ` : "";
  return `
    <div class="col-12 col-sm-6 col-lg-4 col-xl-3" id="col-${id}">
      <div class="device-card" data-id="${id}" onclick="openDetailView('${id}')">
        <div class="device-card-header">
          <div class="device-name">
            <i class="bi bi-broadcast me-2"></i>${name}
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="badge badge-status badge-normal" id="sm-${id}">
              <i class="bi bi-check-circle-fill me-1"></i>ปกติ
            </span>
            <button type="button" class="btn-card-remove" title="ลบเครื่อง" onclick="event.stopPropagation(); removeDevice('${id}')">
              <i class="bi bi-x-lg"></i>
            </button>
          </div>
        </div>
        <div class="device-card-body">
          <div class="vital-row" id="row-pr-${id}">
            <div class="vital-icon"><i class="bi bi-person-bounding-box"></i></div>
            <div class="vital-info">
              <span class="vital-label">มีคนบนเตียง</span>
              <span class="vital-number" id="pr-${id}">—</span>
            </div>
            <span class="vital-unit" id="pru-${id}"></span>
          </div>
          <div class="vital-row" id="row-hr-${id}">
            <div class="vital-icon"><i class="bi bi-heart-pulse"></i></div>
            <div class="vital-info">
              <span class="vital-label">หัวใจ</span>
              <span class="vital-number" id="hr-${id}">—</span>
            </div>
            <span class="vital-unit">BPM</span>
          </div>
          <div class="vital-row" id="row-temp-${id}">
            <div class="vital-icon"><i class="bi bi-thermometer-half"></i></div>
            <div class="vital-info">
              <span class="vital-label">ค่าความร้อน</span>
              <span class="vital-number" id="tr-${id}">—</span>
            </div>
            <span class="vital-unit">°C</span>
          </div>
          <div class="vital-row" id="row-br-${id}">
            <div class="vital-icon"><i class="bi bi-lungs"></i></div>
            <div class="vital-info">
              <span class="vital-label">การหายใจ</span>
              <span class="vital-number" id="br-${id}">—</span>
            </div>
            <span class="vital-unit">ครั้ง/นาที</span>
          </div>
        </div>
        <div class="device-card-footer">
          <small class="text-muted" id="ago-${id}"><i class="bi bi-clock me-1"></i>${note}รอค่าจากเครื่อง</small>
        </div>
      </div>
    </div>`;
}

function ensureCard(id) {
  if (devices.has(id)) {
    return devices.get(id);
  }
  const dev = {
    cfg: { ...defaults },
    vitals: {},
    state: "NORMAL",
    lastMs: 0,
    mqttStatus: "",
  };
  devices.set(id, dev);
  document.getElementById("cardGrid").insertAdjacentHTML("beforeend", cardHtml(id));
  renderEmptyDash();
  return dev;
}

function renderEmptyDash() {
  const el = document.getElementById("emptyDash");
  if (el) {
    el.hidden = devices.size > 0;
  }
}

async function removeDevice(id) {
  if (!window.confirm("ลบเครื่องนี้ออกจากจอ? คนที่ผูกไลน์กับเครื่องนี้จะไม่ได้รับแจ้งแล้ว")) {
    return;
  }
  const res = await fetch("/admin/api/boards/" + encodeURIComponent(id), { method: "DELETE" });
  if (!res.ok) {
    window.alert("ลบไม่ได้ ลองใหม่อีกครั้ง");
    return;
  }
  devices.delete(id);
  const col = document.getElementById("col-" + id);
  if (col) {
    col.remove();
  }
  if (selectedId === id) {
    closeDetailView();
  }
  renderUnregistered();
  renderEmptyDash();
  loadBoards();
}

function setRowAlert(id, key, on) {
  const row = document.getElementById(`row-${key}-${id}`);
  if (!row) {
    return;
  }
  row.classList.toggle("vital-alert", on);
}

function paintCard(id) {
  const dev = devices.get(id);
  if (!dev) {
    return;
  }
  const v = dev.vitals;
  const hrEl = document.getElementById(`hr-${id}`);
  const trEl = document.getElementById(`tr-${id}`);
  const brEl = document.getElementById(`br-${id}`);
  const agoEl = document.getElementById(`ago-${id}`);
  const sm = document.getElementById(`sm-${id}`);
  const card = document.querySelector(`.device-card[data-id="${id}"]`);

  const hr = v.heart_rate ? Number(v.heart_rate) : NaN;
  const temp = v.mlx_ok ? Number(v.t_roi) : NaN;
  const br = v.breath_rate ? Number(v.breath_rate) : NaN;

  if (hrEl) {
    hrEl.textContent = Number.isFinite(hr) ? hr.toFixed(0) : "—";
  }
  if (trEl) {
    trEl.textContent = Number.isFinite(temp) ? temp.toFixed(1) : "—";
  }
  if (brEl) {
    brEl.textContent = Number.isFinite(br) ? br.toFixed(0) : "—";
  }
  const prEl = document.getElementById(`pr-${id}`);
  const pru = document.getElementById(`pru-${id}`);
  if (prEl) {
    if (v.presence === 1) {
      prEl.textContent = "มีคน";
      setRowAlert(id, "pr", false);
    } else if (v.presence === 0) {
      prEl.textContent = "ว่าง";
      setRowAlert(id, "pr", false);
    } else {
      prEl.textContent = "—";
    }
  }
  if (pru) {
    const hot = v.hot_n != null ? v.hot_n + " px" : "";
    pru.textContent = hot;
  }
  setRowAlert(id, "hr", Number.isFinite(hr) && outOfRange(dev, "hr", hr));
  setRowAlert(id, "temp", Number.isFinite(temp) && outOfRange(dev, "temp", temp));
  setRowAlert(id, "br", Number.isFinite(br) && outOfRange(dev, "br", br));

  const st = statusInfo(dev);
  if (sm) {
    sm.className = "badge badge-status " + st.badge;
    sm.innerHTML = `<i class="bi ${st.icon} me-1"></i>${st.text}`;
  }
  if (card) {
    card.classList.toggle("card-warning", st.badge === "badge-warning");
  }
  if (agoEl) {
    const note = notes[id] ? `<i class="bi bi-geo-alt me-1"></i>${notes[id]} · ` : "";
    agoEl.innerHTML = `<i class="bi bi-clock me-1"></i>${note}${ago(dev.lastMs)}`;
  }
  if (selectedId === id) {
    paintDetail(id);
  }
}

function paintDetail(id) {
  const dev = devices.get(id);
  if (!dev) {
    return;
  }
  const v = dev.vitals;
  const hr = v.heart_rate ? Number(v.heart_rate) : NaN;
  const temp = v.mlx_ok ? Number(v.t_roi) : NaN;
  const br = v.breath_rate ? Number(v.breath_rate) : NaN;
  document.getElementById("live-hr").textContent = Number.isFinite(hr) ? hr.toFixed(0) : "—";
  document.getElementById("live-temp").textContent = Number.isFinite(temp) ? temp.toFixed(1) : "—";
  document.getElementById("live-br").textContent = Number.isFinite(br) ? br.toFixed(0) : "—";
  const pr = document.getElementById("live-pr");
  const prNote = document.getElementById("live-pr-note");
  if (pr) {
    pr.textContent = v.presence === 1 ? "มีคน" : v.presence === 0 ? "ว่าง" : "—";
  }
  if (prNote) {
    const bits = [];
    if (v.hot_n != null) {
      bits.push(v.hot_n + " hot px");
    }
    if (v.heat_span != null) {
      bits.push(Number(v.heat_span).toFixed(1) + "° span");
    }
    prNote.textContent = bits.join(" · ");
  }
  const hint = document.getElementById("cal-hint");
  if (hint) {
    const text = offsetHint(dev.cfg);
    hint.hidden = !text || text === "ไม่ได้ปรับเทียบ";
    hint.textContent = text;
  }
}

function fmtOffset(n, unit) {
  const v = Number(n) || 0;
  if (!v) {
    return "";
  }
  const sign = v > 0 ? "+" : "";
  return sign + v + unit;
}

function offsetHint(cfg) {
  const parts = [
    fmtOffset(cfg.hr_offset, " BPM"),
    fmtOffset(cfg.temp_offset, " °C"),
    fmtOffset(cfg.breath_offset, " ครั้ง/นาที"),
  ].filter(Boolean);
  return parts.length ? "กำลังชดเชยค่า " + parts.join(" · ") : "ไม่ได้ปรับเทียบ";
}

function currentConfig(id, extra) {
  const dev = devices.get(id);
  const c = { ...defaults, ...(dev && dev.cfg), ...extra };
  return {
    bed_id: id,
    device_id: id,
    enabled: 1,
    hr_min: Number(c.hr_min),
    hr_max: Number(c.hr_max),
    temp_min: Number(c.temp_min),
    temp_max: Number(c.temp_max),
    breath_min: Number(c.breath_min),
    breath_max: Number(c.breath_max),
    verify_count: Number(c.verify_count),
    verify_sec: Number(c.verify_sec),
    line_repeat_sec: Number(c.line_repeat_sec),
    hr_offset: Number(c.hr_offset) || 0,
    temp_offset: Number(c.temp_offset) || 0,
    breath_offset: Number(c.breath_offset) || 0,
    radar_min_cm: Number(c.radar_min_cm),
    heat_span_min: Number(c.heat_span_min),
    hot_cut: Number(c.hot_cut),
    hot_min: Number(c.hot_min),
  };
}

async function publishConfig(id, extra) {
  const cfg = currentConfig(id, extra);
  const dev = ensureCard(id);
  dev.cfg = { ...dev.cfg, ...cfg };
  try {
    const res = await fetch("/admin/api/bed/config", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(cfg),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.ok) {
      console.error("Save config D1 failed:", d);
      window.alert("บันทึกฐานข้อมูล D1 ไม่สำเร็จ: " + (d.error || res.statusText));
    }
  } catch (err) {
    console.error("Save config D1 failed:", err);
  }
  if (window.mqttClient) {
    window.mqttClient.publish(`health/${id}/config`, JSON.stringify(cfg), { retain: true });
  }
  paintCard(id);
}

function fillForm(id) {
  const dev = devices.get(id);
  if (!dev) {
    return;
  }
  const c = dev.cfg;
  document.getElementById("set-hr-min").value = c.hr_min;
  document.getElementById("set-hr-max").value = c.hr_max;
  document.getElementById("set-temp-min").value = c.temp_min;
  document.getElementById("set-temp-max").value = c.temp_max;
  document.getElementById("set-br-min").value = c.breath_min;
  document.getElementById("set-br-max").value = c.breath_max;
  document.getElementById("set-verify-count").value = c.verify_count;
  document.getElementById("set-verify-sec").value = c.verify_sec;
  document.getElementById("set-repeat-sec").value = c.line_repeat_sec;
  document.getElementById("set-radar-min").value = c.radar_min_cm;
  document.getElementById("set-heat-span").value = c.heat_span_min;
  document.getElementById("set-hot-cut").value = c.hot_cut;
  document.getElementById("set-hot-min").value = c.hot_min;
}

function openDetailView(id) {
  selectedId = id;
  showView("detail-view");
  const name = displayName(id);
  document.getElementById("detail-title").innerHTML =
    `<i class="bi bi-broadcast me-2"></i>${name}`;
  document.getElementById("detail-breadcrumb").textContent = name;
  fillForm(id);
  paintDetail(id);
  renderPeople();
  renderEventLog();

  fetch("/admin/api/bed/config?bed_id=" + encodeURIComponent(id))
    .then((r) => r.json())
    .then((data) => {
      if (data.ok && data.config) {
        const dev = ensureCard(id);
        dev.cfg = { ...dev.cfg, ...data.config };
        fillForm(id);
        paintDetail(id);
      }
    })
    .catch((e) => console.error("Load D1 config err:", e));
}

function showView(id) {
  ["dashboard-view", "detail-view", "messages-view", "help-view"].forEach((vid) => {
    const el = document.getElementById(vid);
    if (el) {
      el.classList.toggle("active", vid === id);
    }
  });
}

function openHelpView() {
  selectedId = null;
  showView("help-view");
}

function closeDetailView() {
  selectedId = null;
  showView("dashboard-view");
}

let lineTemplateDefaults = null;

function fillLineTemplates(templates) {
  const t = templates || {};
  document.getElementById("tpl-online").value = t.online || "";
  document.getElementById("tpl-enter").value = t.enter || "";
  document.getElementById("tpl-repeat").value = t.repeat || "";
  document.getElementById("tpl-recover").value = t.recover || "";
}

function setTplStatus(text) {
  const el = document.getElementById("tpl-status");
  if (el) {
    el.textContent = text || "";
  }
}

async function openMessagesView() {
  selectedId = null;
  showView("messages-view");
  setTplStatus("");
  try {
    const res = await fetch("/admin/api/line-templates");
    const data = await res.json();
    if (!res.ok) {
      setTplStatus(data.error || "โหลดเทมเพลตไม่ได้");
      return;
    }
    lineTemplateDefaults = data.defaults || null;
    fillLineTemplates(data.templates);
  } catch (err) {
    setTplStatus("โหลดเทมเพลตไม่ได้");
  }
}

async function saveLineTemplates(event) {
  event.preventDefault();
  const btn = document.getElementById("tpl-save-btn");
  const templates = {
    online: document.getElementById("tpl-online").value,
    enter: document.getElementById("tpl-enter").value,
    repeat: document.getElementById("tpl-repeat").value,
    recover: document.getElementById("tpl-recover").value,
  };
  try {
    const res = await fetch("/admin/api/line-templates", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ templates }),
    });
    const data = await res.json();
    if (!res.ok) {
      setTplStatus(data.error || "บันทึกไม่ได้");
      return;
    }
    fillLineTemplates(data.templates);
    setTplStatus("บันทึกแล้ว ข้อความรอบถัดไปใช้เวอร์ชันนี้");
    if (btn) {
      const old = btn.innerHTML;
      btn.innerHTML = '<i class="bi bi-check-lg me-2"></i>บันทึกแล้ว';
      setTimeout(() => {
        btn.innerHTML = old;
      }, 1600);
    }
  } catch (err) {
    setTplStatus("บันทึกไม่ได้");
  }
}

function resetLineTemplates() {
  if (lineTemplateDefaults) {
    fillLineTemplates(lineTemplateDefaults);
    setTplStatus("คืนค่าเริ่มต้นในฟอร์มแล้ว กดบันทึกเพื่อใช้จริง");
    return;
  }
  openMessagesView();
}

function showAddError(msg) {
  const el = document.getElementById("add-device-error");
  if (!el) {
    if (msg) {
      window.alert(msg);
    }
    return;
  }
  el.hidden = !msg;
  el.textContent = msg || "";
}

function openAddModal() {
  showAddError("");
  if (addModal) {
    addModal.show();
  }
}

function noteSeen(id, patch) {
  const key = safeId(id);
  if (!key) {
    return;
  }
  const cur = seen.get(key) || {
    vitals: {},
    mqttStatus: "",
    lastMs: 0,
    cfg: {},
    state: "NORMAL",
  };
  const next = { ...cur, ...patch };
  if (patch.cfg) {
    next.cfg = { ...cur.cfg, ...patch.cfg };
  }
  seen.set(key, next);
  renderUnregistered();
}

function promoteSeen(id) {
  const cache = seen.get(id) || {};
  const dev = ensureCard(id);
  if (cache.vitals && Object.keys(cache.vitals).length) {
    dev.vitals = cache.vitals;
  }
  if (cache.mqttStatus) {
    dev.mqttStatus = cache.mqttStatus;
  }
  if (cache.lastMs) {
    dev.lastMs = cache.lastMs;
  }
  if (cache.cfg && Object.keys(cache.cfg).length) {
    dev.cfg = { ...dev.cfg, ...cache.cfg };
  }
  if (cache.state) {
    dev.state = cache.state;
  }
  paintCard(id);
  renderPeople();
  renderUnregistered();
}

function renderUnregistered() {
  const box = document.getElementById("unregisteredBox");
  const list = document.getElementById("unregisteredList");
  if (!box || !list) {
    return;
  }
  const ids = [...seen.keys()].filter((id) => !devices.has(id)).sort();
  if (!ids.length) {
    box.hidden = true;
    list.innerHTML = "";
    return;
  }
  box.hidden = false;
  list.innerHTML = ids
    .map((id) => {
      const s = seen.get(id) || {};
      const st = s.mqttStatus === "offline" ? "ไม่มีสัญญาณ" : "มีสัญญาณ";
      return `<div class="unreg-row">
        <div><strong>${escapeText(id)}</strong><div class="form-text mb-0">${escapeText(st)}</div></div>
        <button type="button" class="btn btn-sm btn-primary" onclick="addSeenDevice('${id}')">เพิ่มเข้าระบบ</button>
      </div>`;
    })
    .join("");
}

function peopleRowsHtml(id) {
  const rows = people.filter((row) => safeId(row.bed_id) === id);
  if (!rows.length) {
    return `<div class="card-recipients-empty">ยังไม่มีใครผูกไลน์</div>`;
  }
  const pendingRows = rows.filter((row) => row.status === "pending");
  const approvedRows = rows.filter((row) => row.status !== "pending");

  let html = "";
  if (pendingRows.length > 0) {
    html += `<div class="pending-approvals-box mb-3" style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px;">
      <div style="font-weight:700;color:#b45309;font-size:13px;margin-bottom:8px;display:flex;align-items:center;gap:6px;">
        <span>⏳ คำขอรออนุมัติ (${pendingRows.length})</span>
      </div>
      <div class="people-list">
        ${pendingRows.map((row) => {
          const uid = row.user_id;
          const name = escapeText(row.display_name || row.user_id || "ผู้ใช้ไลน์");
          const pic = row.picture_url ? `<img src="${escapeText(row.picture_url)}" style="width:24px;height:24px;border-radius:50%;object-fit:cover;">` : "";
          return `<div class="people-row" style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid #fde68a;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:8px;">
              ${pic}
              <strong>${name}</strong>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm btn-success" style="padding:2px 10px;font-size:12px;" onclick="event.stopPropagation(); approvePerson('${uid}','${id}')">อนุมัติ</button>
              <button type="button" class="btn btn-sm btn-outline-danger" style="padding:2px 8px;font-size:12px;" onclick="event.stopPropagation(); rejectPerson('${uid}','${id}')">ปฏิเสธ</button>
            </div>
          </div>`;
        }).join("")}
      </div>
    </div>`;
  }

  if (approvedRows.length > 0) {
    html += `<div style="font-size:12px;font-weight:600;color:#64748b;margin-bottom:6px;">ผู้ติดตามที่อนุมัติแล้ว (${approvedRows.length}):</div>`;
    html += `<div class="people-list">${approvedRows
      .map((row) => {
        const uid = /^[A-Za-z0-9]{10,64}$/.test(row.user_id || "") ? row.user_id : "";
        if (!uid) return "";
        const name = escapeText(row.display_name || row.user_id || "ผู้ใช้ไลน์");
        const pic = row.picture_url ? `<img src="${escapeText(row.picture_url)}" style="width:22px;height:22px;border-radius:50%;object-fit:cover;">` : "";
        const nickTag = row.nickname ? ` <span class="badge bg-light text-primary border ms-1">${escapeText(row.nickname)}</span>` : "";
        return `<div class="people-row" style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;">
          <div style="display:flex;align-items:center;gap:8px;">
            ${pic}
            <strong>${name}</strong>${nickTag}
          </div>
          <button type="button" class="btn btn-sm btn-outline-danger" style="padding:2px 8px;font-size:12px;" onclick="event.stopPropagation(); removePerson('${uid}','${id}')">ลบ</button>
        </div>`;
      })
      .join("")}</div>`;
  } else if (!pendingRows.length) {
    html += `<div class="card-recipients-empty">ยังไม่มีใครผูกไลน์</div>`;
  }

  return html;
}

async function approvePerson(userId, bedId) {
  try {
    const res = await fetch("/admin/api/subscriptions/approve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ user_id: userId, bed_id: bedId }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      window.alert("อนุมัติไม่สำเร็จ: " + (data.error || res.status));
      return;
    }
    const found = people.find((p) => p.user_id === userId && p.bed_id === bedId);
    if (found) found.status = "approved";
    renderPeople();
    window.alert("อนุมัติสำเร็จ และส่งข้อความแจ้งเตือนเข้า LINE ให้ผู้ใช้แล้ว");
  } catch (err) {
    window.alert("เกิดข้อผิดพลาด: " + err.message);
  }
}

async function rejectPerson(userId, bedId) {
  if (!confirm("ต้องการปฏิเสธคำขอนี้ใช่หรือไม่? ระบบจะลบคำขอและแจ้งเตือนเข้า LINE")) return;
  try {
    const res = await fetch("/admin/api/subscriptions/reject", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ user_id: userId, bed_id: bedId }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      window.alert("ปฏิเสธไม่สำเร็จ: " + (data.error || res.status));
      return;
    }
    people = people.filter((p) => !(p.user_id === userId && p.bed_id === bedId));
    renderPeople();
  } catch (err) {
    window.alert("เกิดข้อผิดพลาด: " + err.message);
  }
}

function renderPeople() {
  const detail = document.getElementById("detail-people");
  if (detail && selectedId) {
    detail.innerHTML = peopleRowsHtml(selectedId);
  }
}

async function addSeenDevice(id, note) {
  const bed = safeId(id);
  if (!bed) {
    showAddError("รหัสเครื่องไม่ถูกต้อง เช่น bed-01");
    return false;
  }
  if (!seen.has(bed)) {
    showAddError("ไม่รู้จัก " + bed + " ยังไม่มีสัญญาณจากบอร์ด");
    return false;
  }
  if (devices.has(bed)) {
    showAddError(bed + " มีอยู่แล้ว");
    return false;
  }
  const res = await fetch("/admin/api/boards", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ bed_id: bed }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showAddError(data.error || "เพิ่มเครื่องไม่ได้");
    return false;
  }
  if (note) {
    notes[bed] = note;
    localStorage.setItem("qh-notes", JSON.stringify(notes));
  }
  promoteSeen(bed);
  return true;
}

async function removePerson(userId, bedId) {
  const bed = safeId(bedId);
  if (!userId || !bed) {
    return;
  }
  if (!window.confirm("ลบคนนี้ออกจากรายชื่อรับไลน์ของเตียงนี้?")) {
    return;
  }
  const res = await fetch(
    "/admin/api/subscriptions?user_id=" +
      encodeURIComponent(userId) +
      "&bed_id=" +
      encodeURIComponent(bed),
    { method: "DELETE" }
  );
  if (!res.ok) {
    window.alert("ลบไม่สำเร็จ");
    return;
  }
  people = people.filter((row) => !(row.user_id === userId && row.bed_id === bed));
  renderPeople();
}

async function submitAddDevice(event) {
  event.preventDefault();
  const id = safeId(document.getElementById("add-device-id").value);
  const note = document.getElementById("add-device-note").value.trim();
  if (!id) {
    showAddError("รหัสเครื่องไม่ถูกต้อง เช่น bed-01");
    return;
  }
  const ok = await addSeenDevice(id, note);
  if (!ok) {
    return;
  }
  document.getElementById("add-device-id").value = "";
  document.getElementById("add-device-note").value = "";
  showAddError("");
  if (addModal) {
    addModal.hide();
  }
}

function saveSettings(event) {
  event.preventDefault();
  if (!selectedId) {
    return;
  }
  publishConfig(selectedId, {
    hr_min: Number(document.getElementById("set-hr-min").value),
    hr_max: Number(document.getElementById("set-hr-max").value),
    temp_min: Number(document.getElementById("set-temp-min").value),
    temp_max: Number(document.getElementById("set-temp-max").value),
    breath_min: Number(document.getElementById("set-br-min").value),
    breath_max: Number(document.getElementById("set-br-max").value),
    verify_count: Number(document.getElementById("set-verify-count").value),
    verify_sec: Number(document.getElementById("set-verify-sec").value),
    line_repeat_sec: Number(document.getElementById("set-repeat-sec").value),
    radar_min_cm: Number(document.getElementById("set-radar-min").value),
    heat_span_min: Number(document.getElementById("set-heat-span").value),
    hot_cut: Number(document.getElementById("set-hot-cut").value),
    hot_min: Number(document.getElementById("set-hot-min").value),
  });
  const btn = document.getElementById("save-btn");
  const old = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-check-lg me-2"></i>บันทึกแล้ว';
  setTimeout(() => {
    btn.innerHTML = old;
  }, 1600);
}

function liveNumber(id, key) {
  const v = devices.get(id) && devices.get(id).vitals;
  if (!v) {
    return NaN;
  }
  if (key === "hr") {
    return v.heart_rate ? Number(v.heart_rate) : NaN;
  }
  if (key === "temp") {
    return v.mlx_ok ? Number(v.t_roi) : NaN;
  }
  return v.breath_rate ? Number(v.breath_rate) : NaN;
}

function nextOffset(current, ours, standard) {
  if (standard === "" || !Number.isFinite(ours)) {
    return current;
  }
  const std = Number(standard);
  if (!Number.isFinite(std)) {
    return current;
  }
  return Math.round(((Number(current) || 0) + (std - ours)) * 10) / 10;
}

function calibrateSensor() {
  if (!selectedId) {
    return;
  }
  const hr = liveNumber(selectedId, "hr");
  const temp = liveNumber(selectedId, "temp");
  const br = liveNumber(selectedId, "br");
  document.getElementById("cal-ours-hr").value = Number.isFinite(hr) ? hr.toFixed(0) : "";
  document.getElementById("cal-ours-temp").value = Number.isFinite(temp) ? temp.toFixed(1) : "";
  document.getElementById("cal-ours-br").value = Number.isFinite(br) ? br.toFixed(0) : "";
  document.getElementById("cal-std-hr").value = "";
  document.getElementById("cal-std-temp").value = "";
  document.getElementById("cal-std-br").value = "";
  const cfg = currentConfig(selectedId);
  document.getElementById("cal-preview").textContent = offsetHint(cfg);
  if (calModal) {
    calModal.show();
  }
}

function submitCalibrate(event) {
  event.preventDefault();
  if (!selectedId) {
    return;
  }
  const cfg = currentConfig(selectedId);
  const extra = {
    hr_offset: nextOffset(cfg.hr_offset, liveNumber(selectedId, "hr"), document.getElementById("cal-std-hr").value.trim()),
    temp_offset: nextOffset(cfg.temp_offset, liveNumber(selectedId, "temp"), document.getElementById("cal-std-temp").value.trim()),
    breath_offset: nextOffset(cfg.breath_offset, liveNumber(selectedId, "br"), document.getElementById("cal-std-br").value.trim()),
  };
  publishConfig(selectedId, extra);
  if (calModal) {
    calModal.hide();
  }
}

function resetCalibration() {
  if (!selectedId) {
    return;
  }
  publishConfig(selectedId, { hr_offset: 0, temp_offset: 0, breath_offset: 0 });
  if (calModal) {
    calModal.hide();
  }
}

const broker = window.BROKER || {};
if (typeof mqtt === "undefined") {
  setConnection("ไฟล์เชื่อมต่อหาย", "err");
} else if (!broker.url) {
  setConnection("ยังไม่ได้ตั้งค่าการเชื่อมต่อ", "err");
} else {
  const client = mqtt.connect(broker.url, {
    username: broker.username,
    password: broker.password,
    clientId: `dash-${Math.random().toString(16).slice(2, 10)}`,
    protocolVersion: 4,
    clean: true,
    reconnectPeriod: 3000,
  });
  window.mqttClient = client;

  client.on("connect", () => {
    setConnection("เชื่อมต่อแล้ว", "ok");
    client.subscribe("health/+/vitals");
    client.subscribe("health/+/status");
    client.subscribe("health/+/alert");
    client.subscribe("health/+/config");
  });
  client.on("reconnect", () => setConnection("กำลังเชื่อมใหม่", ""));
  client.on("offline", () => setConnection("จอหลุดการเชื่อมต่อ", "err"));
  client.on("error", (err) => setConnection(err.message, "err"));

  client.on("message", (topic, payload) => {
    const [, id, kind] = topic.split("/");
    const bed = safeId(id);
    if (!bed || !kind) {
      return;
    }
    const raw = payload.toString();
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      data = null;
    }

    const patch = {};
    if (kind === "status") {
      const st = raw.trim().toLowerCase();
      if (st === "online" || st === "offline") {
        patch.mqttStatus = st;
        const prev = devices.has(bed) ? devices.get(bed).mqttStatus : "";
        if (devices.has(bed) && prev !== st) {
          pushEvent(bed, st === "online" ? "เครื่องเชื่อมต่อแล้ว" : "เครื่องไม่มีสัญญาณ");
        }
      }
    } else if (kind === "vitals") {
      patch.vitals = parseVitals(data != null ? data : raw, bed);
      patch.lastMs = Date.now();
      patch.mqttStatus = "online";
    } else if (kind === "config" && data && typeof data === "object" && !Array.isArray(data)) {
      patch.cfg = data;
    } else if (kind === "alert" && data && typeof data === "object") {
      if (data.state) {
        patch.state = data.state;
      }
    }
    noteSeen(bed, patch);

    if (!devices.has(bed)) {
      return;
    }
    const dev = devices.get(bed);
    if (patch.mqttStatus) {
      dev.mqttStatus = patch.mqttStatus;
    }
    if (patch.vitals) {
      dev.vitals = patch.vitals;
      dev.lastMs = patch.lastMs;
      recordVitalsSample(bed, dev.vitals, dev.state === "ALERTING");
    }
    if (patch.cfg) {
      dev.cfg = { ...dev.cfg, ...patch.cfg };
      if (selectedId === bed) {
        fillForm(bed);
      }
    }
    if (patch.state) {
      dev.state = patch.state;
      if (kind === "alert") {
        if (patch.state === "NORMAL") {
          showAlertBar("");
        } else {
          showAlertBar(data.message || JSON.stringify(data));
        }
        pushEvent(bed, data.message || data.state || "แจ้งเตือน");
      }
    }
    paintCard(bed);
  });
}

async function loadBoards() {
  try {
    const res = await fetch("/admin/api/boards");
    const data = await res.json();
    for (const id of data.boards || []) {
      const bed = safeId(id);
      if (!bed) {
        continue;
      }
      ensureCard(bed);
      paintCard(bed);
    }
    people = data.people || [];
    for (const [bed, list] of eventLogs) {
      const names = namesForBed(bed);
      for (const ev of list) {
        if (!ev.names || !ev.names.length) {
          ev.names = names;
        }
      }
    }
    renderPeople();
    renderEventLog();
    renderUnregistered();
    renderEmptyDash();
  } catch (err) {
    setConnection("โหลดรายการเครื่องไม่ได้", "err");
  }
}

let lastAdminLogsFetchMs = 0;

async function syncAdminCloudLive() {
  if (selectedId && Date.now() - lastAdminLogsFetchMs > 4000) {
    lastAdminLogsFetchMs = Date.now();
    fetchBedLogs(selectedId);
  }

  for (const bed of devices.keys()) {
    try {
      const res = await fetch("/api/bed/live?bed_id=" + encodeURIComponent(bed));
      if (!res.ok) continue;
      const data = await res.json();
      if (!data.ok) continue;
      const dev = devices.get(bed);
      if (!dev) continue;

      if (data.status === "online" && Array.isArray(data.vitals)) {
        if (!dev.lastMs || Date.now() - dev.lastMs > 2500) {
          dev.vitals = parseVitals(data.vitals, bed);
          dev.lastMs = Date.now();
          dev.mqttStatus = "online";
          paintCard(bed);
          if (selectedId === bed) {
            paintDetail(bed);
          }
        }
      } else if (data.status === "offline") {
        if (!dev.lastMs || Date.now() - dev.lastMs > 8000) {
          dev.mqttStatus = "offline";
          paintCard(bed);
          if (selectedId === bed) {
            paintDetail(bed);
          }
        }
      }
    } catch (e) {}
  }
}
setInterval(syncAdminCloudLive, 1500);

const vitalsBuffers = new Map();

function recordVitalsSample(bed, vitals, isAlert) {
  if (!vitals) return;
  let buf = vitalsBuffers.get(bed);
  if (!buf) {
    buf = [];
    vitalsBuffers.set(bed, buf);
  }
  buf.push({
    hr: vitals.heart_rate,
    br: vitals.breath_rate,
    temp: vitals.t_roi,
    presence: vitals.presence,
    valid: vitals.valid,
    is_alert: isAlert,
    time: Date.now()
  });
  if (buf.length > 500) {
    buf.splice(0, buf.length - 300);
  }
}

async function flushVitalsAggregates() {
  const now = new Date().toISOString();
  for (const [bed, buf] of vitalsBuffers.entries()) {
    if (!buf || buf.length === 0) continue;
    const samples = [...buf];
    vitalsBuffers.set(bed, []);

    const validHrs = samples.map(s => s.hr).filter(h => h != null && h > 0);
    const validBrs = samples.map(s => s.br).filter(b => b != null && b > 0);
    const validTemps = samples.map(s => s.temp).filter(t => t != null && t > 0);
    const presences = samples.map(s => (s.presence != null && s.presence > 0) ? 1 : 0);
    const anyAlert = samples.some(s => s.is_alert);

    if (validHrs.length === 0 && validBrs.length === 0 && validTemps.length === 0) {
      continue;
    }

    const aggregate = {
      bed_id: bed,
      recorded_at: now,
      hr_avg: validHrs.length ? validHrs.reduce((a, b) => a + b, 0) / validHrs.length : null,
      hr_min: validHrs.length ? Math.min(...validHrs) : null,
      hr_max: validHrs.length ? Math.max(...validHrs) : null,
      br_avg: validBrs.length ? validBrs.reduce((a, b) => a + b, 0) / validBrs.length : null,
      br_min: validBrs.length ? Math.min(...validBrs) : null,
      br_max: validBrs.length ? Math.max(...validBrs) : null,
      temp_avg: validTemps.length ? validTemps.reduce((a, b) => a + b, 0) / validTemps.length : null,
      temp_min: validTemps.length ? Math.min(...validTemps) : null,
      temp_max: validTemps.length ? Math.max(...validTemps) : null,
      presence_ratio: presences.length ? presences.reduce((a, b) => a + b, 0) / presences.length : 1.0,
      is_alert: anyAlert ? 1 : 0
    };

    fetch("/admin/api/vitals/aggregate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(aggregate)
    }).catch(err => console.warn("Failed to flush aggregate:", err));
  }
}

async function triggerManualAlert() {
  if (!selectedId) return;
  const reason = window.prompt("ระบุสาเหตุการแจ้งเตือนฉุกเฉิน (จะส่งเข้า LINE ญาติทันที):", "ผู้ดูแลพบอาการผิดปกติ กรุณาตรวจสอบผู้ป่วย");
  if (!reason) return;
  try {
    const dev = devices.get(selectedId);
    const hr = dev && dev.vitals ? dev.vitals.heart_rate : 130;
    const br = dev && dev.vitals ? dev.vitals.breath_rate : 24;
    const temp = dev && dev.vitals ? dev.vitals.t_roi : 38.5;
    const res = await fetch("/admin/api/alert/manual", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bed_id: selectedId, reason, hr, br, temp })
    });
    const data = await res.json();
    if (data.ok) {
      window.alert(`ส่งแจ้งเตือนฉุกเฉินเข้า LINE สำเร็จ (${data.sent} คน)`);
    } else {
      window.alert(`ส่งไม่สำเร็จ: ${data.reason || data.error || JSON.stringify(data)}`);
    }
  } catch (err) {
    window.alert(`เกิดข้อผิดพลาด: ${err.message}`);
  }
}

async function testLineAlert() {
  if (!selectedId) return;
  if (!window.confirm(`ต้องการทดสอบส่งข้อความ LINE ไปยังผู้ที่ผูกเตียง ${selectedId} ใช่หรือไม่?`)) return;
  try {
    const res = await fetch("/admin/api/alert/manual", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        bed_id: selectedId,
        reason: "ทดสอบการส่งสัญญาณแจ้งเตือนจากระบบ Quiet Health (ระบบทำงานปกติ)",
        hr: 75,
        br: 16,
        temp: 36.6
      })
    });
    const data = await res.json();
    if (data.ok) {
      window.alert(`ทดสอบส่ง LINE สำเร็จ (${data.sent} คน)`);
    } else {
      window.alert(`ส่งไม่สำเร็จ: ${data.reason || data.error || JSON.stringify(data)}`);
    }
  } catch (err) {
    window.alert(`เกิดข้อผิดพลาด: ${err.message}`);
  }
}

function showBedQrModal(id) {
  if (!id) return;
  const baseUrl = window.location.origin;
  const targetUrl = `${baseUrl}/?bed=${encodeURIComponent(id)}`;
  const qrImg = document.getElementById("qr-code-img");
  if (qrImg) {
    qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(targetUrl)}`;
  }
  const input = document.getElementById("qr-bed-id-input");
  if (input) input.value = id;
  const link = document.getElementById("qr-direct-link");
  if (link) link.textContent = targetUrl;
  if (qrModal) qrModal.show();
}

function copyBedCredential() {
  const input = document.getElementById("qr-bed-id-input");
  if (input && input.value) {
    navigator.clipboard.writeText(input.value).then(() => {
      window.alert("คัดลอกรหัส Credential เรียบร้อย: " + input.value);
    }).catch(() => {
      input.select();
      document.execCommand("copy");
      window.alert("คัดลอกรหัส Credential เรียบร้อย: " + input.value);
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  addModal = new bootstrap.Modal(document.getElementById("addDeviceModal"));
  calModal = new bootstrap.Modal(document.getElementById("calibrateModal"));
  const qrEl = document.getElementById("bedQrModal");
  if (qrEl) qrModal = new bootstrap.Modal(qrEl);
  loadBoards();
  setInterval(() => {
    for (const id of devices.keys()) {
      paintCard(id);
    }
  }, 1000);
  setInterval(() => {
    if (selectedId) {
      fetchBedLogs(selectedId);
    }
  }, 15000);
  setInterval(flushVitalsAggregates, 60000);
});
