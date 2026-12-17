const devices = new Map();
const seen = new Map();
const eventLogs = new Map();
const OFFLINE_MS = 20000;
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
  if (selectedId && adminAnalyticsCache) {
    renderAdminChart();
  }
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

const lastValidLockByBed = new Map();

function parseVitals(data, deviceId) {
  if (Array.isArray(data)) {
    const rawPresence = Number(data[0]) || 0;
    const dist = Number(data[1]) || 0;
    const hr = Number(data[2]) || 0;
    const br = Number(data[3]) || 0;
    const valid = Number(data[4]) || 0;
    const hasSignal = dist > 0 && (hr > 0 || br > 0);
    const trulyEmpty = dist <= 0 && hr <= 0 && br <= 0;
    const now = Date.now();
    let prev = lastValidLockByBed.get(deviceId) || { ts: 0, hr: 0, br: 0 };
    if (trulyEmpty) {
      prev = { ts: 0, hr: 0, br: 0 };
      lastValidLockByBed.set(deviceId, prev);
    } else if (hasSignal) {
      prev = { ts: now, hr: hr > 0 ? hr : prev.hr, br: br > 0 ? br : prev.br };
      lastValidLockByBed.set(deviceId, prev);
    }
    const inHold = prev.ts > 0 && (now - prev.ts < 12000);
    const presence = (!trulyEmpty && (hasSignal || inHold || (rawPresence === 1 && valid === 1))) ? 1 : 0;
    return {
      device_id: deviceId,
      presence: presence,
      distance_cm: presence ? dist : 0,
      heart_rate: presence ? (hr > 0 ? hr : prev.hr) : 0,
      breath_rate: presence ? (br > 0 ? br : prev.br) : 0,
      raw_distance_cm: dist,
      raw_hr: hr,
      raw_br: br,
      raw_temp: Number(data[9]) || 0,
      valid: valid,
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
  const calTemp = Number(v.t_roi) + (Number(dev.cfg && dev.cfg.temp_offset) || 0);
  if (v.mlx_ok && v.t_roi != null && Number(v.t_roi) > 0 && outOfRange(dev, "temp", calTemp)) {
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
  try {
    const res = await fetch("/admin/api/boards/" + encodeURIComponent(id) + "?_t=" + Date.now(), {
      method: "DELETE",
      cache: "no-store",
    });
    if (!res.ok) {
      window.alert("ลบไม่ได้ ลองใหม่อีกครั้ง (HTTP " + res.status + ")");
      return;
    }
    devices.delete(id);
    seen.delete(id);
    const col = document.getElementById("col-" + id);
    if (col) {
      col.remove();
    }
    if (selectedId === id) {
      closeDetailView();
    }
    renderUnregistered();
    renderEmptyDash();
    await loadBoards();
  } catch (err) {
    window.alert("ลบไม่สำเร็จ: " + err.message);
  }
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

  const hrOff = Number(dev.cfg && dev.cfg.hr_offset) || 0;
  const tempOff = Number(dev.cfg && dev.cfg.temp_offset) || 0;
  const brOff = Number(dev.cfg && dev.cfg.breath_offset) || 0;

  const hr = v.presence === 1 && v.heart_rate ? Number(v.heart_rate) + hrOff : NaN;
  const temp = v.presence === 1 && v.mlx_ok && Number(v.t_roi) > 0 ? Number(v.t_roi) + tempOff : NaN;
  const br = v.presence === 1 && v.breath_rate ? Number(v.breath_rate) + brOff : NaN;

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
  const hrOff = Number(dev.cfg && dev.cfg.hr_offset) || 0;
  const tempOff = Number(dev.cfg && dev.cfg.temp_offset) || 0;
  const brOff = Number(dev.cfg && dev.cfg.breath_offset) || 0;

  const hr = v.presence === 1 && v.heart_rate ? Number(v.heart_rate) + hrOff : NaN;
  const temp = v.presence === 1 && v.mlx_ok && Number(v.t_roi) > 0 ? Number(v.t_roi) + tempOff : NaN;
  const br = v.presence === 1 && v.breath_rate ? Number(v.breath_rate) + brOff : NaN;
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
    hint.hidden = false;
    hint.textContent = text;
  }

  // Raw Sensor Stream Inspector + Cloud FSM Badge
  const rawDistEl = document.getElementById("raw-dist");
  const rawHrEl = document.getElementById("raw-hr");
  const rawBrEl = document.getElementById("raw-br");
  const rawTempEl = document.getElementById("raw-temp");
  const rawValidEl = document.getElementById("raw-valid-badge");
  const fsmBadgeEl = document.getElementById("cloud-fsm-badge");

  const rDist = v.raw_distance_cm != null ? Number(v.raw_distance_cm) : Number(v.distance_cm);
  const rHr = v.raw_hr != null ? Number(v.raw_hr) : Number(v.heart_rate);
  const rBr = v.raw_br != null ? Number(v.raw_br) : Number(v.breath_rate);
  const rTemp = v.raw_temp != null ? Number(v.raw_temp) : Number(v.t_roi);

  if (rawDistEl) rawDistEl.textContent = Number.isFinite(rDist) && rDist > 0 ? rDist.toFixed(1) + " cm" : "0.0 cm";
  if (rawHrEl) rawHrEl.textContent = Number.isFinite(rHr) && rHr > 0 ? rHr.toFixed(0) + " BPM" : "0 BPM";
  if (rawBrEl) rawBrEl.textContent = Number.isFinite(rBr) && rBr > 0 ? rBr.toFixed(0) + " /น." : "0 /น.";
  if (rawTempEl) rawTempEl.textContent = v.mlx_ok && Number.isFinite(rTemp) && rTemp > 0 ? rTemp.toFixed(1) + " °C" : "—";
  if (rawValidEl) {
    if (isOffline(dev)) {
      rawValidEl.className = "badge bg-secondary-subtle text-secondary-emphasis";
      rawValidEl.textContent = "ออฟไลน์";
    } else if (Number(v.valid) === 1 && rHr > 0 && rBr > 0) {
      rawValidEl.className = "badge bg-success-subtle text-success-emphasis";
      rawValidEl.textContent = "✅ สัญญาณเสถียร (Valid=1)";
    } else {
      rawValidEl.className = "badge bg-warning-subtle text-warning-emphasis";
      rawValidEl.textContent = "⏳ รอล็อกเป้า (Valid=0)";
    }
  }
  if (fsmBadgeEl) {
    const fsmState = (dev.cloudFsm && dev.cloudFsm.state) || dev.state || "NORMAL";
    const fsmCount = dev.cloudFsm && dev.cloudFsm.count ? ` (${dev.cloudFsm.count})` : "";
    if (dev.cfg && dev.cfg.enabled === 0) {
      fsmBadgeEl.className = "badge bg-secondary-subtle text-secondary-emphasis ms-1";
      fsmBadgeEl.textContent = "ปิดแจ้งเตือน LINE";
    } else if (fsmState === "ALERTING") {
      fsmBadgeEl.className = "badge bg-danger text-white ms-1";
      fsmBadgeEl.textContent = "🚨 ALERTING" + fsmCount;
    } else if (fsmState === "PENDING") {
      fsmBadgeEl.className = "badge bg-warning text-dark ms-1";
      fsmBadgeEl.textContent = "⏳ PENDING" + fsmCount;
    } else {
      fsmBadgeEl.className = "badge bg-success-subtle text-success-emphasis ms-1";
      fsmBadgeEl.textContent = "🟢 NORMAL";
    }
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
  return parts.length
    ? "☁️ กำลังชดเชยค่าบน Cloud: " + parts.join(" · ")
    : "☁️ ไม่ได้ตั้งค่าชดเชย (แสดงค่าดิบตรงจากเซ็นเซอร์)";
}

function numFieldOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function currentConfig(id, extra) {
  const dev = devices.get(id);
  const c = { ...defaults, ...(dev && dev.cfg), ...extra };
  return {
    bed_id: id,
    device_id: id,
    enabled: c.enabled === 0 || c.enabled === false ? 0 : 1,
    hr_min: numFieldOr(c.hr_min, 45),
    hr_max: numFieldOr(c.hr_max, 120),
    temp_min: numFieldOr(c.temp_min, 28.0),
    temp_max: numFieldOr(c.temp_max, 38.5),
    breath_min: numFieldOr(c.breath_min, 8),
    breath_max: numFieldOr(c.breath_max, 28),
    verify_count: numFieldOr(c.verify_count, 5),
    verify_sec: numFieldOr(c.verify_sec, 10),
    line_repeat_sec: numFieldOr(c.line_repeat_sec, 60),
    hr_offset: numFieldOr(c.hr_offset, 0),
    temp_offset: numFieldOr(c.temp_offset, 0),
    breath_offset: numFieldOr(c.breath_offset, 0),
  };
}

async function publishConfig(id, extra) {
  const cfg = currentConfig(id, extra);
  const dev = ensureCard(id);
  dev.cfg = { ...dev.cfg, ...cfg };
  let savedOk = false;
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
    } else {
      savedOk = true;
      if (d.config) {
        dev.cfg = { ...dev.cfg, ...d.config };
      }
    }
  } catch (err) {
    console.error("Save config D1 failed:", err);
  }
  // Keep D1 as single source of truth; send zeroed offsets & enabled=0 to legacy MQTT boards
  // so legacy firmware acts as a pure raw-data reporter without double offsets or duplicate alerts
  if (window.mqttClient) {
    window.mqttClient.publish(
      `health/${id}/config`,
      JSON.stringify({
        bed_id: id,
        device_id: id,
        enabled: 0,
        hr_offset: 0,
        temp_offset: 0,
        breath_offset: 0,
      }),
      { retain: true }
    );
  }
  if (selectedId === id) {
    fillForm(id);
    paintDetail(id);
  }
  paintCard(id);
  return savedOk;
}

function fillForm(id) {
  const dev = devices.get(id);
  if (!dev) {
    return;
  }
  const c = dev.cfg;
  const enEl = document.getElementById("set-enabled");
  if (enEl) enEl.checked = c.enabled !== 0;
  document.getElementById("set-hr-min").value = c.hr_min;
  document.getElementById("set-hr-max").value = c.hr_max;
  document.getElementById("set-temp-min").value = c.temp_min;
  document.getElementById("set-temp-max").value = c.temp_max;
  document.getElementById("set-br-min").value = c.breath_min;
  document.getElementById("set-br-max").value = c.breath_max;
  document.getElementById("set-verify-count").value = c.verify_count;
  document.getElementById("set-verify-sec").value = c.verify_sec;
  document.getElementById("set-repeat-sec").value = c.line_repeat_sec != null ? c.line_repeat_sec : 60;
  const hrOffEl = document.getElementById("set-hr-offset");
  const tempOffEl = document.getElementById("set-temp-offset");
  const brOffEl = document.getElementById("set-br-offset");
  if (hrOffEl) hrOffEl.value = Number(c.hr_offset) || 0;
  if (tempOffEl) tempOffEl.value = Number(c.temp_offset) || 0;
  if (brOffEl) brOffEl.value = Number(c.breath_offset) || 0;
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
  loadAdminAnalytics(id);

  fetch("/admin/api/bed/config?bed_id=" + encodeURIComponent(id))
    .then((r) => r.json())
    .then((data) => {
      if (data.ok && data.config) {
        const dev = ensureCard(id);
        dev.cfg = { ...dev.cfg, ...data.config };
        fillForm(id);
        paintDetail(id);
        if (adminAnalyticsCache && selectedId === id) {
          renderAdminChart();
        }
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

async function saveSettings(event) {
  event.preventDefault();
  if (!selectedId) {
    return;
  }
  const hrMin = Number(document.getElementById("set-hr-min").value);
  const hrMax = Number(document.getElementById("set-hr-max").value);
  const tempMin = Number(document.getElementById("set-temp-min").value);
  const tempMax = Number(document.getElementById("set-temp-max").value);
  const brMin = Number(document.getElementById("set-br-min").value);
  const brMax = Number(document.getElementById("set-br-max").value);

  if (hrMin >= hrMax || tempMin >= tempMax || brMin >= brMax) {
    window.alert("ค่าต่ำสุดต้องน้อยกว่าค่าสูงสุดในทุกหมวดสัญญาณชีพ");
    return;
  }

  const enEl = document.getElementById("set-enabled");
  const ok = await publishConfig(selectedId, {
    enabled: enEl && !enEl.checked ? 0 : 1,
    hr_min: hrMin,
    hr_max: hrMax,
    temp_min: tempMin,
    temp_max: tempMax,
    breath_min: brMin,
    breath_max: brMax,
    verify_count: Number(document.getElementById("set-verify-count").value),
    verify_sec: Number(document.getElementById("set-verify-sec").value),
    line_repeat_sec: Number(document.getElementById("set-repeat-sec").value),
    hr_offset: Number(document.getElementById("set-hr-offset").value) || 0,
    temp_offset: Number(document.getElementById("set-temp-offset").value) || 0,
    breath_offset: Number(document.getElementById("set-br-offset").value) || 0,
  });

  const btn = document.getElementById("save-btn");
  const msg = document.getElementById("save-status-msg");
  if (ok) {
    const old = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-check-lg me-2"></i>บันทึกขึ้น Cloud เรียบร้อย';
    if (msg) {
      msg.hidden = false;
      msg.textContent = "✅ บันทึกเกณฑ์และค่าชดเชยลงฐานข้อมูล Cloud D1 แล้ว (มีผลทันที)";
    }
    setTimeout(() => {
      btn.innerHTML = old;
      if (msg) msg.hidden = true;
    }, 2500);
  }
}

function applyPreset(kind) {
  if (kind === "adult") {
    document.getElementById("set-hr-min").value = 50;
    document.getElementById("set-hr-max").value = 110;
    document.getElementById("set-temp-min").value = 35.0;
    document.getElementById("set-temp-max").value = 37.8;
    document.getElementById("set-br-min").value = 10;
    document.getElementById("set-br-max").value = 24;
    document.getElementById("set-verify-count").value = 5;
    document.getElementById("set-verify-sec").value = 10;
    document.getElementById("set-repeat-sec").value = 60;
  } else if (kind === "elderly") {
    document.getElementById("set-hr-min").value = 45;
    document.getElementById("set-hr-max").value = 115;
    document.getElementById("set-temp-min").value = 35.0;
    document.getElementById("set-temp-max").value = 38.0;
    document.getElementById("set-br-min").value = 8;
    document.getElementById("set-br-max").value = 26;
    document.getElementById("set-verify-count").value = 6;
    document.getElementById("set-verify-sec").value = 12;
    document.getElementById("set-repeat-sec").value = 90;
  } else {
    document.getElementById("set-hr-min").value = 45;
    document.getElementById("set-hr-max").value = 120;
    document.getElementById("set-temp-min").value = 28.0;
    document.getElementById("set-temp-max").value = 38.5;
    document.getElementById("set-br-min").value = 8;
    document.getElementById("set-br-max").value = 28;
    document.getElementById("set-verify-count").value = 5;
    document.getElementById("set-verify-sec").value = 10;
    document.getElementById("set-repeat-sec").value = 60;
  }
  const msg = document.getElementById("save-status-msg");
  if (msg) {
    msg.hidden = false;
    msg.textContent = "ℹ️ โหลดค่าเกณฑ์สำเร็จรูปลงฟอร์มแล้ว กดปุ่ม 'บันทึกการตั้งค่าลง Cloud' เพื่อใช้งาน";
  }
}

function clearOffsetsInline() {
  document.getElementById("set-hr-offset").value = 0;
  document.getElementById("set-temp-offset").value = "0.0";
  document.getElementById("set-br-offset").value = 0;
  if (selectedId) {
    publishConfig(selectedId, { hr_offset: 0, temp_offset: 0, breath_offset: 0 });
  }
}

async function resetCloudFsm() {
  if (!selectedId) return;
  try {
    const res = await fetch("/admin/api/bed/fsm-reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bed_id: selectedId }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.ok) {
      const dev = devices.get(selectedId);
      if (dev) {
        dev.state = "NORMAL";
        dev.cloudFsm = { state: "NORMAL", count: 0, reasons: "" };
        showAlertBar("");
        paintCard(selectedId);
        paintDetail(selectedId);
      }
    }
  } catch (e) {
    console.warn("FSM reset failed:", e);
  }
}

function rawLiveNumber(id, key) {
  const v = devices.get(id) && devices.get(id).vitals;
  if (!v) {
    return NaN;
  }
  if (key === "hr") {
    const r = v.raw_hr != null ? Number(v.raw_hr) : Number(v.heart_rate);
    return r > 0 ? r : NaN;
  }
  if (key === "temp") {
    const r = v.raw_temp != null ? Number(v.raw_temp) : Number(v.t_roi);
    return v.mlx_ok && r > 0 ? r : NaN;
  }
  const r = v.raw_br != null ? Number(v.raw_br) : Number(v.breath_rate);
  return r > 0 ? r : NaN;
}

function exactOffsetFromRaw(currentOffset, rawOurs, standard) {
  if (standard === "" || !Number.isFinite(rawOurs)) {
    return currentOffset;
  }
  const std = Number(standard);
  if (!Number.isFinite(std)) {
    return currentOffset;
  }
  return Math.round((std - rawOurs) * 10) / 10;
}

function calibrateSensor() {
  if (!selectedId) {
    return;
  }
  const hr = rawLiveNumber(selectedId, "hr");
  const temp = rawLiveNumber(selectedId, "temp");
  const br = rawLiveNumber(selectedId, "br");
  document.getElementById("cal-ours-hr").value = Number.isFinite(hr) ? hr.toFixed(0) : "ไม่มีสัญญาณสด";
  document.getElementById("cal-ours-temp").value = Number.isFinite(temp) ? temp.toFixed(1) : "ไม่มีสัญญาณสด";
  document.getElementById("cal-ours-br").value = Number.isFinite(br) ? br.toFixed(0) : "ไม่มีสัญญาณสด";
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
    hr_offset: Math.round(exactOffsetFromRaw(cfg.hr_offset, rawLiveNumber(selectedId, "hr"), document.getElementById("cal-std-hr").value.trim())),
    temp_offset: exactOffsetFromRaw(cfg.temp_offset, rawLiveNumber(selectedId, "temp"), document.getElementById("cal-std-temp").value.trim()),
    breath_offset: Math.round(exactOffsetFromRaw(cfg.breath_offset, rawLiveNumber(selectedId, "br"), document.getElementById("cal-std-br").value.trim())),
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
      if (Array.isArray(data)) {
        window._adminBridgeMs = window._adminBridgeMs || {};
        const nowMs = Date.now();
        if (!window._adminBridgeMs[bed] || nowMs - window._adminBridgeMs[bed] >= 2500) {
          window._adminBridgeMs[bed] = nowMs;
          fetch("/api/bed/live", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              bed_id: bed,
              status: "online",
              source: "bridge",
              vitals: data,
              sender_id: "admin-bridge",
            }),
          }).catch(() => {});
        }
      }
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
    const res = await fetch("/admin/api/boards?_t=" + Date.now(), { cache: "no-store" });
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
      const res = await fetch("/api/bed/live?bed_id=" + encodeURIComponent(bed) + "&_t=" + Date.now(), { cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      if (!data.ok) continue;
      const dev = devices.get(bed);
      if (!dev) continue;

      if (data.fsm) {
        dev.cloudFsm = data.fsm;
        dev.state = data.fsm.state || "NORMAL";
        if (selectedId === bed) {
          paintDetail(bed);
        }
      }

      if (data.status === "online" && Array.isArray(data.vitals)) {
        if (!dev.lastMs || Date.now() - dev.lastMs > 2000) {
          dev.vitals = parseVitals(data.vitals, bed);
          dev.lastMs = Date.now();
          dev.mqttStatus = "online";
          paintCard(bed);
          if (selectedId === bed) {
            paintDetail(bed);
          }
        }
      } else if (data.status === "offline") {
        if (!dev.lastMs || Date.now() - dev.lastMs > 18000) {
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
        reason: "ทดสอบการส่งสัญญาณแจ้งเตือนจากระบบ Passive Health (ระบบทำงานปกติ)",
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

let adminChartDays = 1;
let adminChartMetric = "hr";
let adminChartInstance = null;
let adminAnalyticsCache = null;

function setAdminChartDays(days) {
  adminChartDays = Math.min(30, Math.max(1, parseInt(days, 10) || 1));
  document.querySelectorAll("#admin-range-pills button").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.days) === adminChartDays);
  });
  if (selectedId) {
    loadAdminAnalytics(selectedId);
  }
}

function setAdminChartMetric(metric) {
  adminChartMetric = ["hr", "br", "temp", "all"].includes(metric) ? metric : "hr";
  document.querySelectorAll("#admin-metric-tabs button").forEach((btn) => {
    const active = btn.dataset.metric === adminChartMetric;
    btn.classList.toggle("active", active);
    btn.classList.toggle("btn-primary", active);
    btn.classList.toggle("btn-outline-secondary", !active);
  });
  if (adminAnalyticsCache) {
    renderAdminChart();
  }
}

function formatDurationThai(totalMinutes) {
  const m = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (m === 0) return "0 นาที";
  const hrs = Math.floor(m / 60);
  const mins = m % 60;
  if (hrs === 0) return `${mins} นาที`;
  return mins > 0 ? `${hrs} ชม. ${mins} น.` : `${hrs} ชม.`;
}

async function loadAdminAnalytics(id) {
  if (!id) return;
  const subEl = document.getElementById("admin-chart-sub");
  if (subEl) subEl.textContent = `กำลังโหลดสถิติย้อนหลัง ${adminChartDays} วัน...`;
  try {
    const hours = adminChartDays * 24;
    const res = await fetch(
      `/api/vitals/history?bed_id=${encodeURIComponent(id)}&hours=${hours}&_t=${Date.now()}`,
      { cache: "no-store" }
    );
    const data = await res.json();
    if (!data.ok || selectedId !== id) return;
    adminAnalyticsCache = data;
    renderAdminKpis(data);
    renderAdminChart();
  } catch (err) {
    console.error("loadAdminAnalytics error:", err);
    if (subEl) subEl.textContent = "โหลดข้อมูลย้อนหลังไม่สำเร็จ ลองกดรีเฟรชอีกครั้ง";
  }
}

function renderAdminKpis(data) {
  const s = data.summary || {};
  const setTxt = (elId, txt) => {
    const el = document.getElementById(elId);
    if (el) el.textContent = txt;
  };
  const subEl = document.getElementById("admin-chart-sub");
  const rawCount = s.raw_minutes != null ? s.raw_minutes : (data.raw_count || 0);
  if (subEl) {
    subEl.textContent =
      rawCount > 0
        ? `ข้อมูลย้อนหลัง ${adminChartDays} วัน (${data.hours} ชม.) · บันทึกเฉลี่ยทุก 1 นาที รวม ${rawCount.toLocaleString()} นาที`
        : `ยังไม่มีข้อมูลย้อนหลังในช่วง ${adminChartDays} วันล่าสุด (ลองกดเลือกช่วงวันที่กว้างขึ้น)`;
  }

  setTxt("akpi-hr-avg", s.hr_avg != null ? `${Math.round(s.hr_avg)} BPM` : "—");
  setTxt(
    "akpi-hr-range",
    s.hr_min != null && s.hr_max != null
      ? `ต่ำสุด ${Math.round(s.hr_min)} / สูงสุด ${Math.round(s.hr_max)} BPM`
      : "ต่ำสุด — / สูงสุด —"
  );

  setTxt("akpi-br-avg", s.br_avg != null ? `${Math.round(s.br_avg)} /น.` : "—");
  setTxt(
    "akpi-br-range",
    s.br_min != null && s.br_max != null
      ? `ต่ำสุด ${Math.round(s.br_min)} / สูงสุด ${Math.round(s.br_max)} /น.`
      : "ต่ำสุด — / สูงสุด —"
  );

  setTxt("akpi-temp-avg", s.temp_avg != null ? `${Number(s.temp_avg).toFixed(1)} °C` : "—");
  setTxt(
    "akpi-temp-range",
    s.temp_min != null && s.temp_max != null
      ? `ต่ำสุด ${Number(s.temp_min).toFixed(1)} / สูงสุด ${Number(s.temp_max).toFixed(1)} °C`
      : "ต่ำสุด — / สูงสุด —"
  );

  setTxt("akpi-presence", formatDurationThai(s.presence_minutes || 0));
  setTxt(
    "akpi-motion",
    s.motion_avg != null ? `ระดับขยับตัวเฉลี่ย ${Number(s.motion_avg).toFixed(1)}` : "ขยับเฉลี่ย —"
  );

  const alertMins = Number(s.alert_minutes) || 0;
  setTxt("akpi-alerts", `${alertMins} นาที`);
  setTxt("akpi-points", `บันทึกทั้งหมด ${rawCount.toLocaleString()} นาที`);
}

function renderAdminChart() {
  const canvas = document.getElementById("adminTrendChart");
  if (!canvas || typeof Chart === "undefined" || !adminAnalyticsCache) return;

  const history = adminAnalyticsCache.history || [];
  const dev = selectedId ? devices.get(selectedId) : null;
  const cfg = (dev && dev.cfg) || defaults;
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  const gridColor = isDark ? "rgba(148, 163, 184, 0.14)" : "rgba(148, 163, 184, 0.25)";
  const tickColor = isDark ? "#94a3b8" : "#475569";

  const labels = [];
  const hrVals = [];
  const hrMinVals = [];
  const hrMaxVals = [];
  const brVals = [];
  const tempVals = [];
  const alertFlags = [];
  const rowsUsed = [];

  for (const r of history) {
    if ((r.hr_avg || 0) <= 0 && (r.br_avg || 0) <= 0 && (r.temp_avg || 0) <= 0) continue;
    const d = new Date(r.recorded_at);
    const hhmm =
      String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    if (adminChartDays > 1) {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      labels.push(`${dd}/${mm} ${hhmm}`);
    } else {
      labels.push(hhmm);
    }
    hrVals.push(r.hr_avg > 0 ? Math.round(r.hr_avg * 10) / 10 : null);
    hrMinVals.push(r.hr_min > 0 ? Math.round(r.hr_min * 10) / 10 : null);
    hrMaxVals.push(r.hr_max > 0 ? Math.round(r.hr_max * 10) / 10 : null);
    brVals.push(r.br_avg > 0 ? Math.round(r.br_avg * 10) / 10 : null);
    tempVals.push(r.temp_avg > 0 ? Math.round(r.temp_avg * 10) / 10 : null);
    alertFlags.push(r.is_alert ? 1 : 0);
    rowsUsed.push(r);
  }

  const n = labels.length;
  const ptRadius = (ctx) => {
    const isAl = alertFlags[ctx.dataIndex] === 1;
    if (isAl) return 4.5;
    if (n <= 1) return 5;
    return n > 70 ? 0 : 2.5;
  };
  const ptColor = (baseColor) => (ctx) =>
    alertFlags[ctx.dataIndex] === 1 ? "#ef4444" : baseColor;

  const makeLimitLine = (val, label, color) => ({
    label,
    data: n ? new Array(n).fill(Number(val)) : [],
    borderColor: color,
    borderDash: [5, 5],
    borderWidth: 1.25,
    pointRadius: 0,
    pointHoverRadius: 0,
    fill: false,
    tension: 0,
  });

  let datasets = [];
  let scales = {
    x: {
      grid: { display: false },
      ticks: { maxTicksLimit: 8, color: tickColor, font: { size: 11 } },
    },
    y: {
      grid: { color: gridColor },
      ticks: { color: tickColor, font: { size: 11 } },
    },
  };

  if (adminChartMetric === "hr") {
    datasets = [
      {
        label: "ชีพจรเฉลี่ย (BPM)",
        data: n ? hrVals : [0],
        borderColor: "#0284c7",
        backgroundColor: "rgba(2, 132, 199, 0.12)",
        borderWidth: 2.2,
        pointRadius: ptRadius,
        pointHoverRadius: 6,
        pointBackgroundColor: ptColor("#0284c7"),
        tension: 0.28,
        fill: true,
        spanGaps: true,
      },
      makeLimitLine(cfg.hr_max || 120, `เกณฑ์สูง (${cfg.hr_max || 120})`, "rgba(239, 68, 68, 0.55)"),
      makeLimitLine(cfg.hr_min || 45, `เกณฑ์ต่ำ (${cfg.hr_min || 45})`, "rgba(245, 158, 11, 0.55)"),
    ];
    scales.y.suggestedMin = 40;
    scales.y.suggestedMax = 125;
  } else if (adminChartMetric === "br") {
    datasets = [
      {
        label: "การหายใจเฉลี่ย (ครั้ง/น.)",
        data: n ? brVals : [0],
        borderColor: "#06b6d4",
        backgroundColor: "rgba(6, 182, 212, 0.14)",
        borderWidth: 2.2,
        pointRadius: ptRadius,
        pointHoverRadius: 6,
        pointBackgroundColor: ptColor("#06b6d4"),
        tension: 0.28,
        fill: true,
        spanGaps: true,
      },
      makeLimitLine(cfg.breath_max || 28, `เกณฑ์สูง (${cfg.breath_max || 28})`, "rgba(239, 68, 68, 0.55)"),
      makeLimitLine(cfg.breath_min || 8, `เกณฑ์ต่ำ (${cfg.breath_min || 8})`, "rgba(245, 158, 11, 0.55)"),
    ];
    scales.y.suggestedMin = 4;
    scales.y.suggestedMax = 32;
  } else if (adminChartMetric === "temp") {
    datasets = [
      {
        label: "ความร้อนเฉลี่ย (°C)",
        data: n ? tempVals : [0],
        borderColor: "#f59e0b",
        backgroundColor: "rgba(245, 158, 11, 0.14)",
        borderWidth: 2.2,
        pointRadius: ptRadius,
        pointHoverRadius: 6,
        pointBackgroundColor: ptColor("#f59e0b"),
        tension: 0.28,
        fill: true,
        spanGaps: true,
      },
      makeLimitLine(cfg.temp_max || 38.5, `เกณฑ์สูง (${cfg.temp_max || 38.5}°C)`, "rgba(239, 68, 68, 0.55)"),
      makeLimitLine(cfg.temp_min || 28, `เกณฑ์ต่ำ (${cfg.temp_min || 28}°C)`, "rgba(56, 189, 248, 0.55)"),
    ];
    scales.y.suggestedMin = 26;
    scales.y.suggestedMax = 40;
  } else {
    // Combined multi-axis view (HR + BR + Temp)
    datasets = [
      {
        label: "หัวใจ (BPM)",
        data: n ? hrVals : [0],
        yAxisID: "y",
        borderColor: "#0284c7",
        borderWidth: 2,
        pointRadius: n > 70 ? 0 : 2,
        tension: 0.28,
        spanGaps: true,
      },
      {
        label: "หายใจ (/น.)",
        data: n ? brVals : [0],
        yAxisID: "y1",
        borderColor: "#06b6d4",
        borderWidth: 2,
        pointRadius: n > 70 ? 0 : 2,
        tension: 0.28,
        spanGaps: true,
      },
      {
        label: "ความร้อน (°C)",
        data: n ? tempVals : [0],
        yAxisID: "y1",
        borderColor: "#f59e0b",
        borderWidth: 2,
        pointRadius: n > 70 ? 0 : 2,
        tension: 0.28,
        spanGaps: true,
      },
    ];
    scales.y = {
      type: "linear",
      position: "left",
      grid: { color: gridColor },
      ticks: { color: "#0284c7", font: { size: 11 } },
      title: { display: true, text: "BPM", color: "#0284c7", font: { size: 11 } },
    };
    scales.y1 = {
      type: "linear",
      position: "right",
      grid: { drawOnChartArea: false },
      ticks: { color: "#f59e0b", font: { size: 11 } },
      title: { display: true, text: "°C / หายใจ", color: "#f59e0b", font: { size: 11 } },
    };
  }

  if (adminChartInstance) {
    adminChartInstance.destroy();
  }

  adminChartInstance = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: n ? labels : ["ไม่มีข้อมูล"],
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: true,
          position: "top",
          labels: { color: tickColor, boxWidth: 14, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            afterBody: (items) => {
              if (!items || !items.length) return "";
              const r = rowsUsed[items[0].dataIndex];
              if (!r) return "";
              const lines = [];
              if (adminChartMetric === "hr" && r.hr_min > 0 && r.hr_max > 0) {
                lines.push(`ช่วง HR: ${Math.round(r.hr_min)} – ${Math.round(r.hr_max)} BPM`);
              }
              if (r.motion_avg != null) {
                lines.push(`ขยับตัวเฉลี่ย: ${Number(r.motion_avg).toFixed(1)}`);
              }
              if (r.is_alert) {
                lines.push("🚨 สถานะ: หลุดเกณฑ์แจ้งเตือน");
              }
              return lines;
            },
          },
        },
      },
      scales,
    },
  });
}

function exportAdminCsv() {
  if (!adminAnalyticsCache || !Array.isArray(adminAnalyticsCache.history) || !adminAnalyticsCache.history.length) {
    window.alert("ยังไม่มีข้อมูลย้อนหลังสำหรับส่งออก CSV");
    return;
  }
  const bed = selectedId || "bed";
  const header = [
    "recorded_at_thai",
    "recorded_at_iso",
    "hr_avg",
    "hr_min",
    "hr_max",
    "br_avg",
    "br_min",
    "br_max",
    "temp_avg",
    "temp_min",
    "temp_max",
    "motion_avg",
    "is_alert",
  ];
  const rows = [header.join(",")];
  for (const r of adminAnalyticsCache.history) {
    const th = new Date(r.recorded_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }).replace(/,/g, "");
    rows.push([
      `"${th}"`,
      r.recorded_at || "",
      r.hr_avg ?? "",
      r.hr_min ?? "",
      r.hr_max ?? "",
      r.br_avg ?? "",
      r.br_min ?? "",
      r.br_max ?? "",
      r.temp_avg ?? "",
      r.temp_min ?? "",
      r.temp_max ?? "",
      r.motion_avg ?? "",
      r.is_alert ? 1 : 0,
    ].join(","));
  }
  const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${bed}_${adminChartDays}d_vitals.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function loadLineBotInfo() {
  try {
    const res = await fetch("/api/line/bot-info", { cache: "no-store" });
    const data = await res.json();
    if (!data.ok) return;
    const name = data.displayName || "Passive Health";
    const idHtml = data.basicId
      ? (data.addUrl
        ? `(<a href="${escapeText(data.addUrl)}" target="_blank" rel="noopener">${escapeText(data.basicId)}</a>)`
        : `(${escapeText(data.basicId)})`)
      : "";
    document.querySelectorAll(".line-oa-name").forEach((el) => {
      el.textContent = name;
    });
    document.querySelectorAll(".line-oa-id").forEach((el) => {
      el.innerHTML = idHtml;
    });
  } catch (e) {
    console.warn("loadLineBotInfo err:", e);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  addModal = new bootstrap.Modal(document.getElementById("addDeviceModal"));
  calModal = new bootstrap.Modal(document.getElementById("calibrateModal"));
  const qrEl = document.getElementById("bedQrModal");
  if (qrEl) qrModal = new bootstrap.Modal(qrEl);
  loadBoards();
  loadLineBotInfo();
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
  setInterval(() => {
    if (selectedId) {
      loadAdminAnalytics(selectedId);
    }
  }, 60000);
});
