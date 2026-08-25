const devices = new Map();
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
  enabled: true,
  line_user_id: "",
  line_targets: "",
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
const notes = JSON.parse(localStorage.getItem("qh-notes") || "{}");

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

function displayName(id) {
  return id.replace(/^bed-/i, "Bed_");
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
    return "waiting for data";
  }
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 3) {
    return "just now";
  }
  if (s < 60) {
    return s + "s ago";
  }
  return Math.floor(s / 60) + "m ago";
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

function normalizeLineTargets(text) {
  return String(text || "")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter((s) => /^[UCRu][0-9A-Za-z]{20,}$/.test(s))
    .join(",");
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

function statusInfo(dev) {
  if (dev.state === "ALERTING") {
    return { text: "Alert", badge: "badge-warning", icon: "bi-exclamation-triangle-fill" };
  }
  if (dev.state === "PENDING") {
    return { text: "Pending", badge: "badge-pending", icon: "bi-hourglass-split" };
  }
  const v = dev.vitals;
  if (v.presence === 0) {
    return { text: "Empty", badge: "badge-empty", icon: "bi-person-x" };
  }
  if (v.mlx_ok && v.t_roi != null && outOfRange(dev, "temp", Number(v.t_roi))) {
    return { text: "Too Heat", badge: "badge-warning", icon: "bi-thermometer-high" };
  }
  return { text: "Normal", badge: "badge-normal", icon: "bi-check-circle-fill" };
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
          <span class="badge badge-status badge-normal" id="sm-${id}">
            <i class="bi bi-check-circle-fill me-1"></i>Normal
          </span>
        </div>
        <div class="device-card-body">
          <div class="vital-row" id="row-pr-${id}">
            <div class="vital-icon"><i class="bi bi-person-bounding-box"></i></div>
            <div class="vital-info">
              <span class="vital-label">Presence</span>
              <span class="vital-number" id="pr-${id}">—</span>
            </div>
            <span class="vital-unit" id="pru-${id}"></span>
          </div>
          <div class="vital-row" id="row-hr-${id}">
            <div class="vital-icon"><i class="bi bi-heart-pulse"></i></div>
            <div class="vital-info">
              <span class="vital-label">Heart Rate</span>
              <span class="vital-number" id="hr-${id}">—</span>
            </div>
            <span class="vital-unit">BPM</span>
          </div>
          <div class="vital-row" id="row-temp-${id}">
            <div class="vital-icon"><i class="bi bi-thermometer-half"></i></div>
            <div class="vital-info">
              <span class="vital-label">Temperature</span>
              <span class="vital-number" id="tr-${id}">—</span>
            </div>
            <span class="vital-unit">°C</span>
          </div>
          <div class="vital-row" id="row-br-${id}">
            <div class="vital-icon"><i class="bi bi-lungs"></i></div>
            <div class="vital-info">
              <span class="vital-label">Respiration</span>
              <span class="vital-number" id="br-${id}">—</span>
            </div>
            <span class="vital-unit">RPM</span>
          </div>
        </div>
        <div class="device-card-footer">
          <small class="text-muted" id="ago-${id}"><i class="bi bi-clock me-1"></i>${note}waiting for data</small>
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
  };
  devices.set(id, dev);
  document.getElementById("cardGrid").insertAdjacentHTML("beforeend", cardHtml(id));
  return dev;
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
      prEl.textContent = "Occupied";
      setRowAlert(id, "pr", false);
    } else if (v.presence === 0) {
      prEl.textContent = "Empty";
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
    pr.textContent = v.presence === 1 ? "Occupied" : v.presence === 0 ? "Empty" : "—";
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
    hint.textContent = offsetHint(dev.cfg);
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
    fmtOffset(cfg.breath_offset, " RPM"),
  ].filter(Boolean);
  return parts.length ? "Calibration offset " + parts.join(" · ") : "No calibration offset";
}

function currentConfig(id, extra) {
  const dev = devices.get(id);
  const c = { ...defaults, ...(dev && dev.cfg), ...extra };
  return {
    enabled: true,
    hr_min: Number(c.hr_min),
    hr_max: Number(c.hr_max),
    temp_min: Number(c.temp_min),
    temp_max: Number(c.temp_max),
    breath_min: Number(c.breath_min),
    breath_max: Number(c.breath_max),
    verify_count: Number(c.verify_count),
    verify_sec: Number(c.verify_sec),
    line_repeat_sec: Number(c.line_repeat_sec),
    line_user_id: (c.line_user_id || "").split(/[\s,;]+/)[0] || "",
    line_targets: normalizeLineTargets(c.line_targets || c.line_user_id || ""),
    hr_offset: Number(c.hr_offset) || 0,
    temp_offset: Number(c.temp_offset) || 0,
    breath_offset: Number(c.breath_offset) || 0,
    radar_min_cm: Number(c.radar_min_cm),
    heat_span_min: Number(c.heat_span_min),
    hot_cut: Number(c.hot_cut),
    hot_min: Number(c.hot_min),
  };
}

function publishConfig(id, extra) {
  if (!window.mqttClient) {
    return;
  }
  const cfg = currentConfig(id, extra);
  const dev = ensureCard(id);
  dev.cfg = { ...dev.cfg, ...cfg };
  window.mqttClient.publish(`health/${id}/config`, JSON.stringify(cfg), { retain: true });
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
  const targetsEl = document.getElementById("set-line-targets");
  if (targetsEl) {
    const targets = c.line_targets || c.line_user_id || "";
    targetsEl.value = String(targets).split(/[,;]+/).join("\n");
  }
}

function openDetailView(id) {
  selectedId = id;
  document.getElementById("dashboard-view").classList.remove("active");
  document.getElementById("detail-view").classList.add("active");
  const name = displayName(id);
  document.getElementById("detail-title").innerHTML =
    `<i class="bi bi-broadcast me-2"></i>${name}`;
  document.getElementById("detail-breadcrumb").textContent = name;
  fillForm(id);
  paintDetail(id);
}

function closeDetailView() {
  selectedId = null;
  document.getElementById("detail-view").classList.remove("active");
  document.getElementById("dashboard-view").classList.add("active");
}

function openAddModal() {
  if (addModal) {
    addModal.show();
  }
}

function submitAddDevice(event) {
  event.preventDefault();
  const id = document.getElementById("add-device-id").value.trim();
  const note = document.getElementById("add-device-note").value.trim();
  if (!id) {
    return;
  }
  if (note) {
    notes[id] = note;
    localStorage.setItem("qh-notes", JSON.stringify(notes));
  }
  ensureCard(id);
  paintCard(id);
  document.getElementById("add-device-id").value = "";
  document.getElementById("add-device-note").value = "";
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
  btn.innerHTML = '<i class="bi bi-check-lg me-2"></i>Saved';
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

const broker = window.BROKER;
if (typeof mqtt === "undefined") {
  setConnection("mqtt.js missing", "err");
  throw new Error("mqtt missing");
}
if (!broker || !broker.url) {
  setConnection("no broker.js", "err");
  throw new Error("broker missing");
}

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
  setConnection("Connected", "ok");
  client.subscribe("health/+/vitals");
  client.subscribe("health/+/status");
  client.subscribe("health/+/alert");
  client.subscribe("health/+/config");
});
client.on("reconnect", () => setConnection("Reconnecting", ""));
client.on("offline", () => setConnection("Offline", "err"));
client.on("error", (err) => setConnection(err.message, "err"));

client.on("message", (topic, payload) => {
  const [, id, kind] = topic.split("/");
  if (!id) {
    return;
  }
  const dev = ensureCard(id);
  let data;
  try {
    data = JSON.parse(payload.toString());
  } catch (err) {
    if (kind === "status") {
      paintCard(id);
    }
    return;
  }
  if (kind === "config") {
    dev.cfg = { ...dev.cfg, ...data };
    if (selectedId === id) {
      fillForm(id);
    }
    paintCard(id);
    return;
  }
  if (kind === "alert") {
    if (data.state) {
      dev.state = data.state;
    }
    if (data.state === "NORMAL") {
      showAlertBar("");
    } else {
      showAlertBar(data.message || JSON.stringify(data));
    }
    paintCard(id);
    return;
  }
  if (kind === "vitals") {
    dev.vitals = parseVitals(data, id);
    dev.lastMs = Date.now();
    if (dev.state === "ALERTING" || dev.state === "PENDING") {
      // keep machine state until an alert topic updates it
    }
    paintCard(id);
  }
});

ensureCard("bed-01");

document.addEventListener("DOMContentLoaded", () => {
  addModal = new bootstrap.Modal(document.getElementById("addDeviceModal"));
  calModal = new bootstrap.Modal(document.getElementById("calibrateModal"));
  setInterval(() => {
    for (const id of devices.keys()) {
      const agoEl = document.getElementById(`ago-${id}`);
      const dev = devices.get(id);
      if (agoEl && dev) {
        const note = notes[id] ? `<i class="bi bi-geo-alt me-1"></i>${notes[id]} · ` : "";
        agoEl.innerHTML = `<i class="bi bi-clock me-1"></i>${note}${ago(dev.lastMs)}`;
      }
    }
  }, 1000);
});
