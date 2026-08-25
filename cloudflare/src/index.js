const FAMILY_COOKIE = "qh_uid";
const ADMIN_COOKIE = "qh_admin";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      await ensureSchema(env);
      if (request.method === "GET" && url.pathname === "/") {
        return handleFamilyHome(request, env);
      }
      if (request.method === "GET" && url.pathname === "/help") {
        return page(helpHtml());
      }
      if (request.method === "GET" && url.pathname === "/login") {
        return redirectLogin(env);
      }
      if (request.method === "GET" && url.pathname === "/callback") {
        return handleCallback(env, url);
      }
      if (request.method === "POST" && url.pathname === "/bind") {
        return handleBind(request, env);
      }
      if (request.method === "GET" && url.pathname === "/admin") {
        return handleAdmin(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/login") {
        return handleAdminLogin(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/logout") {
        return handleAdminLogout();
      }
      if (request.method === "GET" && url.pathname === "/admin/api/boards") {
        return handleListBoards(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/api/boards") {
        return handleAddBoard(request, env);
      }
      if (request.method === "DELETE" && url.pathname.startsWith("/admin/api/boards/")) {
        return handleDeleteBoard(request, env, url);
      }
      if (request.method === "DELETE" && url.pathname === "/admin/api/subscriptions") {
        return handleDeleteSub(request, env, url);
      }
      if (request.method === "GET" && url.pathname === "/admin/api/line-templates") {
        return handleGetLineTemplates(request, env);
      }
      if (request.method === "PUT" && url.pathname === "/admin/api/line-templates") {
        return handlePutLineTemplates(request, env);
      }
      if (request.method === "GET" && url.pathname.startsWith("/dash/")) {
        return serveDash(request, env, url);
      }
      if (request.method === "POST" && url.pathname === "/alert") {
        return handleAlert(request, env);
      }
      if (request.method === "GET" && url.pathname === "/favicon.ico") {
        return new Response(null, { status: 204 });
      }
      if (request.method === "GET" && url.pathname === "/health") {
        return json({ ok: true });
      }
      return new Response("Not found", { status: 404 });
    } catch (err) {
      return json({ error: String(err.message || err) }, 500);
    }
  },
};

async function ensureSchema(env) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS boards (
      bed_id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT ''
    )`
  ).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`
  ).run();
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function page(html, headers = {}) {
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
}

function redirectLogin(env) {
  if (!env.LINE_LOGIN_CHANNEL_ID || !env.LINE_LOGIN_CALLBACK) {
    return page(msgHtml("ยังเปิดเข้าสู่ระบบด้วยไลน์ไม่ได้ แจ้งคนติดตั้ง"));
  }
  const u = new URL("https://access.line.me/oauth2/v2.1/authorize");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", env.LINE_LOGIN_CHANNEL_ID);
  u.searchParams.set("redirect_uri", env.LINE_LOGIN_CALLBACK);
  u.searchParams.set("state", "login");
  u.searchParams.set("scope", "profile openid");
  return Response.redirect(u.toString(), 302);
}

async function handleFamilyHome(request, env) {
  const user = await requireFamily(request, env);
  if (!user) {
    return page(familyHomeHtml());
  }
  const boards = await listBoards(env);
  if (!boards.length) {
    return page(msgHtml("ยังไม่มีเครื่องในระบบ ให้คนติดตั้งเสียบปลั๊กแล้วกดเพิ่มเครื่องในจอดูแลก่อน"));
  }
  const sub = await env.DB.prepare(
    "SELECT bed_id FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1"
  )
    .bind(user.user_id)
    .first();
  if (sub && sub.bed_id) {
    return page(doneHtml(user.display_name, sub.bed_id));
  }
  return page(bindHtml(user.display_name, boards));
}

async function handleCallback(env, url) {
  const code = url.searchParams.get("code");
  if (!code) {
    return page(msgHtml("ยกเลิกการล็อกอิน"));
  }
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: env.LINE_LOGIN_CALLBACK,
    client_id: env.LINE_LOGIN_CHANNEL_ID,
    client_secret: env.LINE_LOGIN_CHANNEL_SECRET,
  });
  const tokenRes = await fetch("https://api.line.me/oauth2/v2.1/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const token = await tokenRes.json();
  if (!token.access_token) {
    return page(msgHtml("LINE token failed: " + JSON.stringify(token)));
  }
  const meRes = await fetch("https://api.line.me/v2/profile", {
    headers: { Authorization: "Bearer " + token.access_token },
  });
  const me = await meRes.json();
  if (!me.userId) {
    return page(msgHtml("ไม่ได้รับ userId จาก LINE"));
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO users (user_id, display_name, picture_url, is_admin, created_at)
     VALUES (?, ?, ?, 0, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       display_name = excluded.display_name,
       picture_url = excluded.picture_url`
  )
    .bind(me.userId, me.displayName || "", me.pictureUrl || "", now)
    .run();

  return new Response(null, {
    status: 302,
    headers: {
      Location: "/",
      "Set-Cookie": `${FAMILY_COOKIE}=${me.userId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`,
    },
  });
}

async function handleBind(request, env) {
  const user = await requireFamily(request, env);
  if (!user) {
    return Response.redirect(new URL("/login", request.url).toString(), 302);
  }
  const boards = await listBoards(env);
  const form = await request.formData();
  const bed = normalizeBed(form.get("bed_id"));
  if (!bed || !boards.includes(bed)) {
    return page(bindHtml(user.display_name, boards, "ยังไม่พบรหัสนี้ ให้คนดูจอกดเพิ่มเครื่องก่อน แล้วลองใหม่"));
  }
  const now = new Date().toISOString();
  await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(user.user_id).run();
  await env.DB.prepare(
    "INSERT INTO subscriptions (user_id, bed_id, created_at) VALUES (?, ?, ?)"
  )
    .bind(user.user_id, bed, now)
    .run();
  return page(doneHtml(user.display_name, bed));
}

async function handleAdmin(request, env) {
  if (!(await isAdmin(request, env))) {
    return page(adminLoginHtml());
  }
  const res = await env.ASSETS.fetch(new URL("https://assets.local/index.html"));
  if (!res.ok) {
    return page(msgHtml("Dashboard files missing (" + res.status + "). Deploy dash assets again."));
  }
  const broker = {
    url: env.MQTT_WSS_URL || "",
    username: env.MQTT_USERNAME || "",
    password: env.MQTT_PASSWORD || "",
  };
  let html = await res.text();
  html = html.replace(
    "<script src=\"/dash/app.js\"></script>",
    `<script>window.BROKER = ${JSON.stringify(broker)};</script>\n    <script src="/dash/app.js"></script>`
  );
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

async function handleAdminLogin(request, env) {
  const form = await request.formData();
  const pass = String(form.get("password") || "");
  if (!env.ADMIN_PASS || pass !== env.ADMIN_PASS) {
    return page(adminLoginHtml("รหัสไม่ถูกต้อง"));
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: "/admin",
      "Set-Cookie": `${ADMIN_COOKIE}=${await adminToken(env)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`,
    },
  });
}

function handleAdminLogout() {
  const headers = new Headers({ Location: "/admin" });
  headers.append("Set-Cookie", `${ADMIN_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  headers.append("Set-Cookie", `${ADMIN_COOKIE}=; Path=/admin; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return new Response(null, { status: 302, headers });
}

async function handleListBoards(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  return json({ boards: await listBoards(env), people: await listPeople(env) });
}

async function handleAddBoard(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const ct = request.headers.get("content-type") || "";
  let raw = "";
  if (ct.includes("json")) {
    const body = await request.json().catch(() => ({}));
    raw = body.bed_id;
  } else {
    const form = await request.formData();
    raw = form.get("bed_id");
  }
  const bed = normalizeBed(raw);
  if (!bed) {
    return json({ error: "รหัสเครื่องไม่ถูกต้อง เช่น bed-01" }, 400);
  }
  const existing = await env.DB.prepare("SELECT bed_id FROM boards WHERE bed_id = ?")
    .bind(bed)
    .first();
  if (existing) {
    return json({ error: `${bed} มีอยู่แล้ว` }, 409);
  }
  const now = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO boards (bed_id, created_at, created_by) VALUES (?, ?, ?)"
  )
    .bind(bed, now, "admin")
    .run();
  return json({ ok: true, bed_id: bed });
}

async function handleDeleteSub(request, env, url) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const userId = String(url.searchParams.get("user_id") || "").trim();
  const bed = normalizeBed(url.searchParams.get("bed_id"));
  if (!userId || !bed) {
    return json({ error: "invalid" }, 400);
  }
  await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ? AND bed_id = ?")
    .bind(userId, bed)
    .run();
  return json({ ok: true });
}

async function handleDeleteBoard(request, env, url) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const bed = normalizeBed(decodeURIComponent(url.pathname.split("/").pop() || ""));
  if (!bed) {
    return json({ error: "invalid board id" }, 400);
  }
  await env.DB.prepare("DELETE FROM subscriptions WHERE bed_id = ?").bind(bed).run();
  await env.DB.prepare("DELETE FROM boards WHERE bed_id = ?").bind(bed).run();
  return json({ ok: true, bed_id: bed });
}

async function serveDash(request, env, url) {
  if (url.pathname === "/dash/broker.js") {
    if (!(await isAdmin(request, env))) {
      return new Response("Unauthorized", { status: 401 });
    }
    const broker = {
      url: env.MQTT_WSS_URL || "",
      username: env.MQTT_USERNAME || "",
      password: env.MQTT_PASSWORD || "",
    };
    return new Response(`window.BROKER = ${JSON.stringify(broker)};\n`, {
      headers: { "content-type": "application/javascript; charset=utf-8" },
    });
  }
  const assetPath = url.pathname.replace(/^\/dash/, "") || "/index.html";
  return env.ASSETS.fetch(new URL("https://assets.local" + assetPath));
}

function normalizeBed(raw) {
  const bed = String(raw || "")
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(bed)) {
    return "";
  }
  return bed;
}

async function listBoards(env) {
  const rows = await env.DB.prepare("SELECT bed_id FROM boards ORDER BY created_at").all();
  return (rows.results || []).map((row) => row.bed_id);
}

async function listPeople(env) {
  const rows = await env.DB.prepare(
    `SELECT u.user_id, u.display_name, s.bed_id
     FROM subscriptions s
     JOIN users u ON u.user_id = s.user_id
     ORDER BY s.created_at DESC`
  ).all();
  return rows.results || [];
}

async function requireFamily(request, env) {
  const uid = cookie(request, FAMILY_COOKIE);
  if (!uid) {
    return null;
  }
  return env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(uid).first();
}

async function adminToken(env) {
  const data = new TextEncoder().encode((env.ADMIN_PASS || "") + "|quiet-health-admin");
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function isAdmin(request, env) {
  if (!env.ADMIN_PASS) {
    return false;
  }
  return cookie(request, ADMIN_COOKIE) === (await adminToken(env));
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function thaiNow() {
  return new Date().toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) {
    return s + " วินาที";
  }
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (r === 0) {
    return m + " นาที";
  }
  return m + " นาที " + r + " วินาที";
}

const DEFAULT_LINE_TEMPLATES = {
  online: "🟢 {device_id} เชื่อมต่อแล้ว\n⏰ {time}\n{mqtt_line}",
  enter: "🔴 แจ้งเตือน {device_id}\n{hr_line}\n{br_line}\n{temp_line}\n⏰ {time}\n{streak_line}",
  repeat:
    "🟠 ยังพบผิดปกติ {device_id}{repeat_n}\n{repeat_vitals}{elapsed_line}\n⏰ {time}",
  recover: "✅ {device_id} กลับสู่ปกติแล้ว\n{vitals_row}{duration_line}\n⏰ {time}",
};

function applyTemplate(tpl, vars) {
  return String(tpl || "")
    .replace(/\{([a-z0-9_]+)\}/gi, (_, key) => {
      const v = vars[key];
      return v == null ? "" : String(v);
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function lineVars(payload) {
  const id = payload.device_id || "bed";
  const now = thaiNow();
  const hr = num(payload.hr);
  const br = num(payload.br);
  const mlxOk = payload.mlx_ok === 1 || payload.mlx_ok === true;
  const temp = mlxOk || payload.mlx_ok == null ? num(payload.temp) : null;
  const hrMin = num(payload.hr_min);
  const hrMax = num(payload.hr_max);
  const brMin = num(payload.breath_min);
  const brMax = num(payload.breath_max);
  const tMin = num(payload.temp_min);
  const tMax = num(payload.temp_max);
  const count = num(payload.count);
  const elapsed = num(payload.elapsed_sec);
  const lineN = num(payload.line_n);
  const rssi = num(payload.wifi_rssi);
  const elapsedText = elapsed != null ? formatDuration(elapsed) : "";
  const streakBits = [];
  if (count != null) {
    streakBits.push(count + " ครั้ง");
  }
  if (elapsedText) {
    streakBits.push(elapsedText);
  }
  const hrShort =
    hr != null
      ? "❤️ " +
        Math.round(hr) +
        " BPM" +
        (hrMin != null && hrMax != null ? " (" + hrMin + "-" + hrMax + ")" : "")
      : "";
  const brShort = br != null ? "🫁 " + Math.round(br) + " RPM" : "";
  const tempShort = temp != null ? "🌡 " + temp.toFixed(1) + "°C" : "";
  let durationLine = "";
  if (elapsed != null || count != null) {
    durationLine = "\n⏱ ผิดปกติทั้งหมด";
    if (elapsedText) {
      durationLine += " " + elapsedText;
    }
    if (count != null) {
      durationLine += " (นับ " + count + " ครั้ง)";
    }
  }
  return {
    device_id: id,
    time: now,
    hr: hr != null ? String(Math.round(hr)) : "",
    br: br != null ? String(Math.round(br)) : "",
    temp: temp != null ? temp.toFixed(1) : "",
    hr_min: hrMin != null ? String(hrMin) : "",
    hr_max: hrMax != null ? String(hrMax) : "",
    br_min: brMin != null ? String(brMin) : "",
    br_max: brMax != null ? String(brMax) : "",
    temp_min: tMin != null ? String(tMin) : "",
    temp_max: tMax != null ? String(tMax) : "",
    count: count != null ? String(count) : "",
    elapsed: elapsedText,
    line_n: lineN != null ? String(lineN) : "",
    wifi_rssi: rssi != null ? String(rssi) : "",
    mqtt_line: rssi != null ? "📡 WiFi: " + rssi + " dBm | MQTT: HiveMQ" : "📡 MQTT: HiveMQ",
    hr_line: vitalLine("❤️", "อัตราหัวใจ", hr, "BPM", hrMin, hrMax, 0),
    br_line: vitalLine("🫁", "การหายใจ", br, "RPM", brMin, brMax, 0),
    temp_line: vitalLine("🌡", "อุณหภูมิ", temp, "°C", tMin, tMax, 1),
    hr_short: hrShort,
    br_short: brShort,
    temp_short: tempShort,
    repeat_vitals: [hrShort, brShort, tempShort].filter(Boolean).join("\n"),
    vitals_row: [
      hr != null ? "❤️ " + Math.round(hr) + " BPM" : "",
      brShort,
      tempShort,
    ]
      .filter(Boolean)
      .join(" | "),
    streak_line: streakBits.length ? "⚠️ ตรวจพบต่อเนื่อง " + streakBits.join(" ") : "",
    repeat_n: lineN != null ? " (ครั้งที่ " + lineN + ")" : "",
    elapsed_line: elapsedText ? "\n⏱ ต่อเนื่อง " + elapsedText : "",
    duration_line: durationLine,
  };
}

function vitalLine(icon, label, value, unit, min, max, digits) {
  if (value == null) {
    return icon + " " + label + ": —";
  }
  const txt = digits === 1 ? value.toFixed(1) : String(Math.round(value));
  if (min == null || max == null) {
    return icon + " " + label + ": " + txt + " " + unit;
  }
  if (value < min) {
    return (
      icon + " " + label + ": " + txt + " " + unit + " ต่ำ\n   (ต่ำกว่าเกณฑ์ " + min + "-" + max + ")"
    );
  }
  if (value > max) {
    return (
      icon + " " + label + ": " + txt + " " + unit + " สูง\n   (เกินเกณฑ์ " + min + "-" + max + ")"
    );
  }
  return icon + " " + label + ": " + txt + " " + unit + " ปกติ";
}

function composeLineText(payload, templates) {
  const event = String(payload.event || payload.state || "").toUpperCase();
  const key =
    event === "ONLINE"
      ? "online"
      : event === "ENTER" || event === "ALERTING"
        ? "enter"
        : event === "REPEAT"
          ? "repeat"
          : event === "RECOVER" || event === "NORMAL"
            ? "recover"
            : "";
  if (!key) {
    return String(payload.message || JSON.stringify(payload)).slice(0, 900);
  }
  const custom = templates && String(templates[key] || "").trim();
  const tpl = custom || DEFAULT_LINE_TEMPLATES[key];
  return applyTemplate(tpl, lineVars(payload)).slice(0, 900);
}

function normalizeTemplates(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const key of Object.keys(DEFAULT_LINE_TEMPLATES)) {
    const text = String(src[key] == null ? DEFAULT_LINE_TEMPLATES[key] : src[key]);
    out[key] = text.slice(0, 2000);
  }
  return out;
}

async function loadLineTemplates(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?")
    .bind("line_templates")
    .first();
  if (!row || !row.value) {
    return { ...DEFAULT_LINE_TEMPLATES };
  }
  try {
    return normalizeTemplates(JSON.parse(row.value));
  } catch (err) {
    return { ...DEFAULT_LINE_TEMPLATES };
  }
}

async function handleGetLineTemplates(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  return json({
    templates: await loadLineTemplates(env),
    defaults: { ...DEFAULT_LINE_TEMPLATES },
  });
}

async function handlePutLineTemplates(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const templates = body.reset
    ? { ...DEFAULT_LINE_TEMPLATES }
    : normalizeTemplates(body.templates || body);
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind("line_templates", JSON.stringify(templates))
    .run();
  return json({ ok: true, templates });
}

async function handleAlert(request, env) {
  const key = request.headers.get("x-alert-key") || "";
  if (!env.ALERT_HOOK_KEY || key !== env.ALERT_HOOK_KEY) {
    return json({ error: "unauthorized" }, 401);
  }
  const payload = await request.json().catch(() => ({}));
  const deviceId = normalizeBed(payload.device_id);
  const boards = await listBoards(env);
  if (!deviceId || !boards.includes(deviceId)) {
    return json({ error: "unknown board" }, 400);
  }
  const text = composeLineText(payload, await loadLineTemplates(env)).slice(0, 900);
  const targets = await targetsForBed(env, deviceId);
  if (targets.length === 0) {
    return json({ ok: true, sent: 0, reason: "no recipients" });
  }
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) {
    return json({ error: "LINE token missing on Worker" }, 500);
  }
  let sent = 0;
  const errors = [];
  for (const to of targets) {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
      },
      body: JSON.stringify({
        to,
        messages: [{ type: "text", text }],
      }),
    });
    if (res.ok) {
      sent++;
    } else {
      errors.push({ to, status: res.status, body: await res.text() });
    }
  }
  return json({ ok: errors.length === 0, sent, tried: targets.length, errors });
}

async function targetsForBed(env, bedId) {
  const people = await env.DB.prepare("SELECT user_id FROM subscriptions WHERE bed_id = ?")
    .bind(bedId)
    .all();
  return [...new Set((people.results || []).map((row) => row.user_id))];
}

function cookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return "";
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shell(title, inner) {
  return `<!doctype html>
<html lang="th"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  body{font-family:"Noto Sans Thai",system-ui,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:24px}
  main{max-width:420px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px}
  h1{margin:0 0 16px;font-size:28px}
  ol,ul{padding-left:20px;line-height:1.7}
  a{color:#0284c7}
  button,input{font:inherit;padding:10px 12px;border-radius:10px;border:1px solid #cbd5e1;width:100%;box-sizing:border-box}
  button{background:#0284c7;color:#fff;border:0;cursor:pointer;margin-top:8px}
  code{background:#f8fafc;padding:2px 6px;border-radius:6px}
  .ok{color:#047857}
  .err{color:#b91c1c}
</style></head><body><main>${inner}</main></body></html>`;
}

function familyHomeHtml() {
  return shell(
    "รับการแจ้งเตือน",
    `<h1>รับการแจ้งเตือนในไลน์</h1>
     <p>เมื่อค่าบนเตียงผิดปกติ ระบบจะส่งข้อความมาที่ไลน์ของคุณ</p>
     <p style="background:#fef2f2;padding:12px;border-radius:12px;font-size:14px">ไม่ใช่เครื่องมือแพทย์ ไม่ใช้แทนการเรียกหมอ</p>
     <ol>
       <li>แอดเพื่อนไลน์ <strong>good good</strong></li>
       <li>กดปุ่มด้านล่าง เข้าสู่ระบบด้วยไลน์</li>
       <li>กรอกรหัสเครื่องที่ติดไว้ เช่น <code>bed-01</code></li>
       <li>เสร็จแล้วปิดหน้านี้ได้ รอข้อความในไลน์</li>
     </ol>
     <p><a href="/login"><button type="button">เข้าสู่ระบบด้วยไลน์</button></a></p>
     <p style="font-size:14px"><a href="/help">อ่านวิธีใช้แบบละเอียด</a></p>`
  );
}

function helpHtml() {
  return shell(
    "วิธีใช้",
    `<h1>วิธีใช้ Quiet Health</h1>
     <p style="background:#fef2f2;padding:12px;border-radius:12px;font-size:14px">ช่วยเฝ้าเตียงแล้วส่งไลน์เมื่อค่าผิดปกติ <strong>ไม่ใช่เครื่องมือแพทย์</strong></p>
     <h2 style="font-size:18px">คนที่บ้าน</h2>
     <ol>
       <li>แอดเพื่อนไลน์ <strong>good good</strong></li>
       <li>เปิด <a href="/">หน้าผูกเครื่อง</a> เข้าสู่ระบบด้วยไลน์</li>
       <li>กรอกรหัสบนเครื่อง เช่น <code>bed-01</code></li>
       <li>ปิดหน้าได้ รอข้อความในไลน์</li>
     </ol>
     <p>ถ้าขึ้นว่ายังไม่พบรหัส ให้คนติดตั้งกดเพิ่มเครื่องในจอดูแลก่อน</p>
     <h2 style="font-size:18px">คนดูจอ</h2>
     <ol>
       <li>เปิด <a href="/admin">จอดูแลเตียง</a> ใส่รหัสผ่านที่ได้รับ</li>
       <li>เสียบปลั๊กเครื่อง รอรหัสโผล่ แล้วกดเพิ่มเข้าระบบ</li>
       <li>กดการ์ดเตียงเพื่อดูค่า ตั้งเกณฑ์ และดูคนที่รับไลน์</li>
     </ol>
     <h2 style="font-size:18px">วางเครื่อง</h2>
     <ul>
       <li>หันเซ็นเซอร์เข้าหาคนบนเตียง อย่าคว่ำลงโต๊ะ</li>
       <li>เสียบปลั๊ก รอประมาณ 1 นาที</li>
     </ul>
     <p><a href="/">กลับไปผูกเครื่อง</a></p>`
  );
}

function adminLoginHtml(error) {
  return `<!doctype html>
<html lang="th" data-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Quiet Health Admin</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  body{font-family:"Noto Sans Thai",Inter,system-ui,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;min-height:100vh;display:grid;place-items:center}
  main{width:min(400px,92vw);background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;box-shadow:0 10px 15px -3px rgba(0,0,0,0.07)}
  .brand{display:flex;align-items:center;gap:10px;margin-bottom:18px}
  .icon{width:40px;height:40px;border-radius:12px;background:#0284c7;color:#fff;display:grid;place-items:center;font-weight:700}
  h1{margin:0;font-size:22px}
  p{color:#64748b}
  .err{color:#dc2626}
  input,button{font:inherit;width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid #e2e8f0}
  button{background:#0284c7;color:#fff;border:0;margin-top:10px;cursor:pointer;font-weight:600}
</style></head><body><main>
  <div class="brand"><div class="icon">Q</div><div><h1>Quiet Health</h1><div style="color:#64748b;font-size:13px">จอดูแลเตียง</div></div></div>
  <p>ใส่รหัสผ่านที่ได้รับมา แล้วเข้าดูเครื่อง</p>
  ${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
  <form method="post" action="/admin/login">
    <p><input type="password" name="password" placeholder="รหัสผ่าน" required></p>
    <p><button type="submit">เข้าสู่ระบบ</button></p>
  </form>
</main></body></html>`;
}

function bindHtml(name, boards, error) {
  const hint = boards.length ? boards.join(", ") : "ยังไม่มีเครื่อง";
  return shell(
    "ผูกเครื่อง",
    `<h1>ผูกเครื่อง</h1>
     <p>สวัสดี <strong>${escapeHtml(name || "")}</strong></p>
     ${error ? `<p class="err">${escapeHtml(error)}</p>` : "<p>ใส่รหัสเครื่องที่ติดไว้ เช่น bed-01 เพื่อรับข้อความไลน์เมื่อค่าผิดปกติ</p>"}
     <form method="post" action="/bind">
       <p><input name="bed_id" placeholder="${escapeHtml(hint)}" required></p>
       <p><button type="submit">บันทึก</button></p>
     </form>
     <p style="font-size:14px"><a href="/help">อ่านวิธีใช้</a></p>`
  );
}

function doneHtml(name, bed) {
  return shell(
    "สำเร็จ",
    `<h1 class="ok">ผูกเครื่องแล้ว</h1>
     <p><strong>${escapeHtml(name || "")}</strong> จะได้รับข้อความไลน์จากเครื่อง <code>${escapeHtml(bed)}</code></p>
     <p>ปิดหน้านี้ได้เลย ไม่ต้องเปิดค้าง รอข้อความในไลน์เมื่อมีเรื่อง</p>
     <p style="font-size:14px"><a href="/help">อ่านวิธีใช้</a></p>`
  );
}

function msgHtml(msg) {
  return shell("Quiet Health", `<p>${msg}</p><p><a href="/">กลับ</a></p>`);
}
