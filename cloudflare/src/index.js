const FAMILY_COOKIE = "qh_uid";
const ADMIN_COOKIE = "qh_admin";

let schemaChecked = false;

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
      if (request.method === "POST" && (url.pathname === "/webhook" || url.pathname === "/api/line/webhook")) {
        return handleLineWebhook(request, env);
      }
      if ((request.method === "GET" || request.method === "POST") && url.pathname === "/logout") {
        return new Response(null, {
          status: 302,
          headers: {
            Location: "/",
            "Set-Cookie": `${FAMILY_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
          },
        });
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
      if (request.method === "POST" && url.pathname === "/unbind") {
        return handleUnbind(request, env);
      }
      if (request.method === "GET" && url.pathname === "/api/vitals/history") {
        return handleGetVitalsHistory(request, env, url);
      }
      if (request.method === "POST" && url.pathname === "/api/bed/nickname") {
        return handleUpdateNickname(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/api/vitals/aggregate") {
        return handlePostVitalsAggregate(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/api/alert/manual") {
        return handleManualAlert(request, env);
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
      if (request.method === "POST" && url.pathname === "/admin/api/subscriptions/approve") {
        return handleApproveSub(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/api/subscriptions/reject") {
        return handleRejectSub(request, env);
      }
      if (request.method === "GET" && url.pathname === "/admin/api/settings/auto-approve") {
        return handleGetAutoApproveSetting(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/api/settings/auto-approve") {
        return handleSetAutoApproveSetting(request, env);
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
  if (schemaChecked) return;
  try {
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
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS vitals_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bed_id TEXT NOT NULL,
        recorded_at TEXT NOT NULL,
        hr_avg REAL,
        hr_min REAL,
        hr_max REAL,
        br_avg REAL,
        br_min REAL,
        br_max REAL,
        temp_avg REAL,
        temp_min REAL,
        temp_max REAL,
        presence_ratio REAL NOT NULL DEFAULT 1.0,
        is_alert INTEGER NOT NULL DEFAULT 0
      )`
    ).run();
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS alert_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bed_id TEXT NOT NULL,
        started_at TEXT NOT NULL,
        resolved_at TEXT,
        trigger_reason TEXT NOT NULL,
        peak_hr REAL,
        peak_br REAL,
        peak_temp REAL,
        line_sent INTEGER NOT NULL DEFAULT 0,
        snapshot_data TEXT NOT NULL DEFAULT ''
      )`
    ).run();
    schemaChecked = true;
  } catch (err) {
    console.error("ensureSchema error:", err);
  }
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

function redirectLogin(env, targetBed = "") {
  if (!env.LINE_LOGIN_CHANNEL_ID || !env.LINE_LOGIN_CALLBACK) {
    return page(msgHtml("ยังเปิดเข้าสู่ระบบด้วยไลน์ไม่ได้ แจ้งคนติดตั้ง"));
  }
  const u = new URL("https://access.line.me/oauth2/v2.1/authorize");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", env.LINE_LOGIN_CHANNEL_ID);
  u.searchParams.set("redirect_uri", env.LINE_LOGIN_CALLBACK);
  u.searchParams.set("state", targetBed ? `bind:${targetBed}` : "login");
  u.searchParams.set("scope", "profile openid");
  return Response.redirect(u.toString(), 302);
}

async function handleFamilyHome(request, env) {
  const url = new URL(request.url);
  const qBed = normalizeBed(url.searchParams.get("bed") || url.searchParams.get("bed_id"));
  const user = await requireFamily(request, env);
  if (!user) {
    if (qBed) {
      return redirectLogin(env, qBed);
    }
    return page(familyHomeHtml());
  }

  // If user scanned QR code (?bed=...) and is logged in:
  if (qBed) {
    const boards = await listBoards(env);
    if (boards.includes(qBed)) {
      const now = new Date().toISOString();
      await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(user.user_id).run();
      await env.DB.prepare(
        "INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname) VALUES (?, ?, ?, 'approved', '')"
      )
        .bind(user.user_id, qBed, now)
        .run();
      return Response.redirect(new URL("/", request.url).origin + "/", 302);
    }
  }

  const boards = await listBoards(env);
  if (!boards.length) {
    return page(msgHtml("ยังไม่มีเครื่องในระบบ ให้คนติดตั้งเสียบปลั๊กแล้วกดเพิ่มเครื่องในจอดูแลก่อน"));
  }
  const sub = await env.DB.prepare(
    "SELECT bed_id, status, nickname FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1"
  )
    .bind(user.user_id)
    .first();
  if (sub && sub.bed_id) {
    return page(familyBedViewHtml(user, sub.bed_id, sub.nickname || "", env));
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

  // If OAuth state came from QR code scan (e.g. state=bind:bed-01)
  const state = url.searchParams.get("state") || "";
  if (state.startsWith("bind:")) {
    const autoBed = normalizeBed(state.slice(5));
    if (autoBed) {
      const boards = await listBoards(env);
      if (boards.includes(autoBed)) {
        await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(me.userId).run();
        await env.DB.prepare(
          "INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname) VALUES (?, ?, ?, 'approved', '')"
        )
          .bind(me.userId, autoBed, now)
          .run();
      }
    }
  }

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
  const nickname = String(form.get("nickname") || "").trim().slice(0, 40);

  if (!bed || !boards.includes(bed)) {
    return page(bindHtml(user.display_name, boards, "ไม่พบรหัสเครื่อง (Credential) นี้ กรุณาตรวจสอบรหัสบนตัวเครื่องหรือสแกน QR Code ประจำเครื่อง"));
  }
  const now = new Date().toISOString();

  // Device Credential Match -> Instant approved access!
  await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(user.user_id).run();
  await env.DB.prepare(
    "INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname) VALUES (?, ?, ?, 'approved', ?)"
  )
    .bind(user.user_id, bed, now, nickname)
    .run();

  const baseUrl = env.LINE_LOGIN_CALLBACK
    ? new URL(env.LINE_LOGIN_CALLBACK).origin
    : "https://quiet-health.pakiyhm.workers.dev";

  const bedLabel = nickname ? `${nickname} (${bed})` : bed;
  await sendLinePush(
    env,
    user.user_id,
    `✅ เชื่อมต่อเตียง [${bedLabel}] เรียบร้อยแล้ว!\n\nแตะเมนูใน LINE หรือคลิกลิงก์ด้านล่างเพื่อเปิดดูสดได้ทันที:\n👉 ${baseUrl}/`
  );

  return Response.redirect(new URL("/", request.url).toString(), 302);
}

async function handleUpdateNickname(request, env) {
  const user = await requireFamily(request, env);
  if (!user) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const bedId = normalizeBed(body.bed_id);
  const nickname = String(body.nickname || "").trim().slice(0, 40);
  if (!bedId) {
    return json({ error: "missing bed_id" }, 400);
  }
  await env.DB.prepare(
    "UPDATE subscriptions SET nickname = ? WHERE user_id = ? AND bed_id = ?"
  ).bind(nickname, user.user_id, bedId).run();

  return json({ ok: true, bed_id: bedId, nickname });
}

async function handleUnbind(request, env) {
  const user = await requireFamily(request, env);
  if (!user) {
    return Response.redirect(new URL("/login", request.url).toString(), 302);
  }
  await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(user.user_id).run();
  return Response.redirect(new URL("/", request.url).toString(), 302);
}

async function handleGetVitalsHistory(request, env, url) {
  const bedId = normalizeBed(url.searchParams.get("bed_id"));
  if (!bedId) {
    return json({ error: "missing bed_id" }, 400);
  }
  const hours = Math.min(72, Math.max(1, parseInt(url.searchParams.get("hours") || "24", 10)));
  const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  const rows = await env.DB.prepare(
    `SELECT recorded_at, hr_avg, hr_min, hr_max, br_avg, temp_avg, presence_ratio, is_alert
     FROM vitals_history
     WHERE bed_id = ? AND recorded_at >= ?
     ORDER BY recorded_at ASC
     LIMIT 2000`
  )
    .bind(bedId, since)
    .all();
  return json({ ok: true, bed_id: bedId, hours, count: (rows.results || []).length, history: rows.results || [] });
}

async function handlePostVitalsAggregate(request, env) {
  const key = request.headers.get("x-alert-key") || "";
  const isAdm = await isAdmin(request, env);
  if (!isAdm && (!env.ALERT_HOOK_KEY || key !== env.ALERT_HOOK_KEY)) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const bedId = normalizeBed(body.bed_id);
  if (!bedId) {
    return json({ error: "invalid bed_id" }, 400);
  }
  const now = body.recorded_at || new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO vitals_history 
     (bed_id, recorded_at, hr_avg, hr_min, hr_max, br_avg, br_min, br_max, temp_avg, temp_min, temp_max, presence_ratio, is_alert)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      bedId,
      now,
      num(body.hr_avg),
      num(body.hr_min),
      num(body.hr_max),
      num(body.br_avg),
      num(body.br_min),
      num(body.br_max),
      num(body.temp_avg),
      num(body.temp_min),
      num(body.temp_max),
      num(body.presence_ratio != null ? body.presence_ratio : 1.0),
      body.is_alert ? 1 : 0
    )
    .run();
  return json({ ok: true });
}

async function handleManualAlert(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const deviceId = normalizeBed(body.bed_id);
  if (!deviceId) {
    return json({ error: "invalid bed_id" }, 400);
  }
  const reason = String(body.reason || "แจ้งเตือนฉุกเฉินจากผู้ดูแลที่หน้าจอ");
  const payload = {
    device_id: deviceId,
    event: "ENTER",
    state: "ALERTING",
    hr: body.hr != null ? body.hr : 130,
    br: body.br != null ? body.br : 24,
    temp: body.temp != null ? body.temp : 38.8,
    message: reason,
  };
  return dispatchLineAlert(payload, env);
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

async function sendLinePush(env, toUserId, messageText) {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN || !toUserId) return false;
  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
      },
      body: JSON.stringify({
        to: toUserId,
        messages: [{ type: "text", text: String(messageText).slice(0, 950) }],
      }),
    });
    return res.ok;
  } catch (err) {
    console.error("sendLinePush err:", err);
    return false;
  }
}

async function handleApproveSub(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const userId = String(body.user_id || "").trim();
  const bedId = normalizeBed(body.bed_id);
  if (!userId || !bedId) {
    return json({ error: "invalid request" }, 400);
  }

  await env.DB.prepare(
    "UPDATE subscriptions SET status = 'approved' WHERE user_id = ? AND bed_id = ?"
  ).bind(userId, bedId).run();

  const baseUrl = env.LINE_LOGIN_CALLBACK
    ? new URL(env.LINE_LOGIN_CALLBACK).origin
    : "https://quiet-health.pakiyhm.workers.dev";

  await sendLinePush(
    env,
    userId,
    `🎉 ผู้ดูแลได้อนุมัติให้คุณติดตามเตียง [${bedId}] เรียบร้อยแล้ว!\n\nแตะเมนูด้านล่างหรือกดลิงก์เพื่อเปิดดูสดได้ทันที:\n👉 ${baseUrl}/`
  );

  return json({ ok: true, user_id: userId, bed_id: bedId, status: "approved" });
}

async function handleRejectSub(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const userId = String(body.user_id || "").trim();
  const bedId = normalizeBed(body.bed_id);
  if (!userId || !bedId) {
    return json({ error: "invalid request" }, 400);
  }

  await env.DB.prepare(
    "DELETE FROM subscriptions WHERE user_id = ? AND bed_id = ?"
  ).bind(userId, bedId).run();

  await sendLinePush(
    env,
    userId,
    `❌ ขออภัย ผู้ดูแลไม่อนุมัติคำขอผูกเตียง [${bedId}]\nหากต้องการเลือกเตียงใหม่ สามารถเปิดเมนู LINE OA ได้ตลอดเวลาครับ`
  );

  return json({ ok: true, user_id: userId, bed_id: bedId });
}

async function handleGetAutoApproveSetting(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const row = await env.DB.prepare(
    "SELECT value FROM settings WHERE key = 'auto_approve_binding'"
  ).first();
  return json({ auto_approve: row ? row.value === "1" : false });
}

async function handleSetAutoApproveSetting(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const enabled = body.auto_approve ? "1" : "0";
  await env.DB.prepare(
    `INSERT INTO settings (key, value) VALUES ('auto_approve_binding', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).bind(enabled).run();
  return json({ ok: true, auto_approve: enabled === "1" });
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
    `SELECT u.user_id, u.display_name, u.picture_url, s.bed_id, s.status, s.created_at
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
  enter: "🔴 แจ้งเตือนฉุกเฉิน: {device_id}\n⚠️ พบค่าสัญญาณชีพหลุดเกณฑ์ต่อเนื่อง\n{hr_line}\n{br_line}\n{temp_line}\n⏰ {time}\n{streak_line}",
  repeat: "🟠 ยังพบผิดปกติ: {device_id}{repeat_n}\n{repeat_vitals}{elapsed_line}\n⏰ {time}",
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
  const elapsedText = elapsed != null ? formatDuration(elapsed) : "";
  const streakBits = [];
  if (count != null) {
    streakBits.push(count + " ครั้ง");
  }
  if (elapsedText) {
    streakBits.push(elapsedText);
  }

  let durationLine = "";
  if (elapsed != null && elapsed > 0) {
    durationLine = "\n⏱ ผิดปกติต่อเนื่องรวม " + formatDuration(elapsed);
  }

  return {
    device_id: id,
    time: now,
    hr_line: vitalLine("❤️", "หัวใจ", hr, "BPM", hrMin, hrMax, 0),
    br_line: vitalLine("🫁", "การหายใจ", br, "ครั้ง/นาที", brMin, brMax, 0),
    temp_line: vitalLine("🌡️", "อุณหภูมิ", temp, "°C", tMin, tMax, 1),
    repeat_vitals: [
      vitalLine("❤️", "หัวใจ", hr, "BPM", hrMin, hrMax, 0),
      vitalLine("🫁", "การหายใจ", br, "ครั้ง/นาที", brMin, brMax, 0),
      vitalLine("🌡️", "อุณหภูมิ", temp, "°C", tMin, tMax, 1),
    ].join("\n"),
    vitals_row: [
      hr != null ? "❤️ " + Math.round(hr) + " BPM" : "",
      br != null ? "🫁 " + Math.round(br) + " ครั้ง/นาที" : "",
      temp != null ? "🌡️ " + temp.toFixed(1) + " °C" : "",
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
    return icon + " " + label + ": " + txt + " " + unit + " (ต่ำกว่าเกณฑ์ " + min + "-" + max + ")";
  }
  if (value > max) {
    return icon + " " + label + ": " + txt + " " + unit + " (เกินเกณฑ์ " + min + "-" + max + ")";
  }
  return icon + " " + label + ": " + txt + " " + unit + " ปกติ";
}

function composeLineText(payload, templates) {
  const event = String(payload.event || payload.state || "").toUpperCase();
  const key =
    event === "ENTER" || event === "ALERTING"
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
  const isAdm = await isAdmin(request, env);
  if (!isAdm && (!env.ALERT_HOOK_KEY || key !== env.ALERT_HOOK_KEY)) {
    return json({ error: "unauthorized" }, 401);
  }
  const payload = await request.json().catch(() => ({}));
  return dispatchLineAlert(payload, env);
}

async function dispatchLineAlert(payload, env) {
  const deviceId = normalizeBed(payload.device_id);
  const boards = await listBoards(env);
  if (!deviceId || !boards.includes(deviceId)) {
    return json({ error: "unknown board" }, 400);
  }
  
  // FILTER: Only send LINE alerts for emergency events (ENTER, ALERTING, REPEAT, RECOVER)
  // Skip ONLINE greetings to prevent spam
  const event = String(payload.event || payload.state || "").toUpperCase();
  if (event === "ONLINE") {
    return json({ ok: true, sent: 0, reason: "online notifications skipped" });
  }

  const templates = await loadLineTemplates(env);
  let text = composeLineText(payload, templates);

  const baseUrl = env.LINE_LOGIN_CALLBACK
    ? new URL(env.LINE_LOGIN_CALLBACK).origin
    : "https://quiet-health.pakiyhm.workers.dev";
  text += `\n\n👉 ดูเตียงคนไข้สด: ${baseUrl}/`;

  const targets = await targetsForBed(env, deviceId);
  if (targets.length === 0) {
    return json({ ok: true, sent: 0, reason: "no recipients" });
  }
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) {
    return json({ error: "LINE token missing on Worker" }, 500);
  }
  let sent = 0;
  const errors = [];
  for (const t of targets) {
    const to = t.user_id;
    const label = t.nickname ? `${t.nickname} (${deviceId})` : deviceId;
    const userText = text.replace(new RegExp(deviceId, "g"), label);
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
      },
      body: JSON.stringify({
        to,
        messages: [{ type: "text", text: userText.slice(0, 950) }],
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
  const people = await env.DB.prepare("SELECT user_id, nickname FROM subscriptions WHERE bed_id = ? AND status = 'approved'")
    .bind(bedId)
    .all();
  return people.results || [];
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
  return String(s || "")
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
  body{font-family:"Noto Sans Thai",system-ui,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:20px}
  main{max-width:440px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:24px;box-shadow:0 10px 15px -3px rgba(0,0,0,0.05)}
  h1{margin:0 0 16px;font-size:24px;font-weight:700}
  ol,ul{padding-left:20px;line-height:1.7}
  a{color:#0284c7;text-decoration:none}
  a:hover{text-decoration:underline}
  button,input{font:inherit;padding:12px 14px;border-radius:12px;border:1px solid #cbd5e1;width:100%;box-sizing:border-box}
  button{background:#0284c7;color:#fff;border:0;cursor:pointer;margin-top:8px;font-weight:600}
  button:hover{background:#0369a1}
  code{background:#f8fafc;padding:3px 7px;border-radius:6px;font-weight:600;color:#0369a1}
  .ok{color:#047857}
  .err{color:#b91c1c}
</style></head><body><main>${inner}</main></body></html>`;
}

function familyHomeHtml() {
  return shell(
    "รับการแจ้งเตือน",
    `<h1>ติดตามเตียงคนไข้</h1>
     <p style="color:#64748b;font-size:15px;margin-bottom:18px">ผูกเตียงคนไข้กับ LINE OA เพื่อรับแจ้งเตือนฉุกเฉิน และกดดูชีพจรสดได้ตลอดเวลา</p>
     <div style="background:#fef2f2;border:1px solid #fee2e2;color:#991b1b;padding:12px 14px;border-radius:12px;font-size:13px;line-height:1.5;margin-bottom:20px">
       ⚠️ <strong>ระบบเฝ้าระวังเบื้องต้น</strong> ไม่ใช่เครื่องมือแพทย์ ไม่ใช้แทนการเรียกรถฉุกเฉิน (โทร 1669)
     </div>
     <ol style="color:#334155;font-size:14px;margin-bottom:24px">
       <li>เข้าสู่ระบบด้วย LINE บัญชีของคุณ</li>
       <li>กรอกรหัสเตียง เช่น <code>bed-01</code></li>
       <li>กดเข้าดูชีพจรสด และกราฟย้อนหลัง 24 ชม. ได้ทันที</li>
     </ol>
     <p><a href="/login"><button type="button">เข้าสู่ระบบด้วย LINE</button></a></p>
     <p style="font-size:13px;text-align:center;margin-top:16px"><a href="/help">วิธีใช้ระบบอย่างละเอียด</a></p>`
  );
}

function helpHtml() {
  return shell(
    "วิธีใช้",
    `<h1>วิธีใช้ Quiet Health</h1>
     <p style="background:#fef2f2;padding:12px;border-radius:12px;font-size:14px">ช่วยเฝ้าเตียงแล้วส่งไลน์เมื่อค่าผิดปกติ <strong>ไม่ใช่เครื่องมือแพทย์</strong></p>
     <h2 style="font-size:18px">คนที่บ้าน (ผู้ดูแล)</h2>
     <ol>
       <li>แอดเพื่อนไลน์ Official Account</li>
       <li>กดปุ่ม <strong>"ดูเตียงของฉัน"</strong> บน Rich Menu</li>
       <li>กรอกรหัสเตียง เช่น <code>bed-01</code></li>
       <li>หน้าจอจะแสดงค่าชีพจรสด กราฟย้อนหลัง 24 ชม. และแจ้งเตือนเมื่อหลุดเกณฑ์</li>
     </ol>
     <h2 style="font-size:18px">คนดูจอ (Admin)</h2>
     <ol>
       <li>เปิด <a href="/admin">จอดูแลเตียง</a> ใส่รหัสผ่านที่ได้รับ</li>
       <li>เสียบปลั๊กเครื่อง รอรหัสโผล่ แล้วกดเพิ่มเข้าระบบ</li>
       <li>ดูค่าสดทุก 0.5 วินาที และกดส่งเตือนไลน์ได้จากหน้าจอ</li>
     </ol>
     <p><a href="/">กลับไปหน้าหลัก</a></p>`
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
  const hint = boards.length ? boards.join(", ") : "เช่น bed-01";
  return shell(
    "เชื่อมต่อเตียงคนไข้",
    `<h1>เชื่อมต่อเครื่องเตียง</h1>
     <p style="color:#64748b;margin-bottom:14px">สวัสดีคุณ <strong>${escapeHtml(name || "ผู้ดูแล")}</strong></p>
     ${error ? `<p class="err">${escapeHtml(error)}</p>` : `<p style='font-size:14px;color:#334155'>ใส่รหัสประจำเครื่อง (Device Credential) หรือสแกน QR Code เพื่อเปิดดูเตียงคนไข้สดได้ทันที</p>`}
     <form method="post" action="/bind">
       <div style="margin-bottom:12px">
         <label style="font-size:12px;font-weight:600;color:#475569;display:block;margin-bottom:4px">รหัสประจำเครื่อง (Device Credential)</label>
         <input name="bed_id" placeholder="${escapeHtml(hint)}" required autofocus autocomplete="off" autocorrect="off" autocapitalize="off">
       </div>
       <div style="margin-bottom:16px">
         <label style="font-size:12px;font-weight:600;color:#475569;display:block;margin-bottom:4px">ชื่อเรียกเตียงสำหรับคุณ (เช่น เตียงคุณพ่อ, เตียงคุณยาย)</label>
         <input name="nickname" placeholder="เช่น เตียงคุณพ่อ (ไม่บังคับ)">
       </div>
       <p><button type="submit">🚀 เชื่อมต่อและเปิดดูเตียง</button></p>
     </form>
     <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;padding:12px;font-size:13px;color:#0369a1;margin-top:16px">
       💡 <strong>สแกน QR Code:</strong> หากมีสติกเกอร์ QR Code ติดบนตัวเครื่อง สามารถใช้กล้องมือถือสแกนเพื่อเปิดดูเตียงได้ทันทีโดยไม่ต้องพิมพ์
     </div>
     <p style="font-size:13px;text-align:center;margin-top:16px"><a href="/help">วิธีใช้ระบบ</a> &bull; <a href="/logout" style="color:#ef4444">ออกจากระบบ</a></p>`
  );
}

function pendingApprovalHtml(user, bedId) {
  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <title>รอการอนุมัติเตียง ${escapeHtml(bedId)} — Quiet Health</title>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --primary: #0284c7;
      --warning: #f59e0b;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      font-family: "Noto Sans Thai", system-ui, sans-serif;
      background: var(--bg);
      color: var(--text);
      margin: 0;
      padding: 20px;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
    }
    .card {
      background: #fff;
      border: 1px solid var(--border);
      border-radius: 24px;
      padding: 32px 24px;
      max-width: 420px;
      width: 100%;
      text-align: center;
      box-shadow: 0 10px 25px -5px rgba(0,0,0,0.05);
    }
    .user-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: #e0f2fe;
      color: #0369a1;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 20px;
    }
    .user-pill img { width: 24px; height: 24px; border-radius: 50%; object-fit: cover; }
    .icon-badge {
      width: 68px;
      height: 68px;
      background: #fffbeb;
      border: 2px solid #fef3c7;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 32px;
      margin: 0 auto 16px;
    }
    h2 { font-size: 20px; font-weight: 700; margin: 0 0 8px; color: var(--text); }
    .bed-tag {
      display: inline-block;
      font-size: 16px;
      font-weight: 700;
      color: var(--primary);
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      padding: 4px 16px;
      border-radius: 999px;
      margin-bottom: 16px;
    }
    p { font-size: 14px; color: var(--muted); line-height: 1.6; margin: 0 0 24px; }
    .btn-row { display: flex; flex-direction: column; gap: 10px; }
    .btn {
      display: block;
      width: 100%;
      padding: 12px;
      border-radius: 12px;
      font-size: 14px;
      font-weight: 600;
      border: none;
      cursor: pointer;
      text-decoration: none;
      box-sizing: border-box;
    }
    .btn-refresh { background: var(--primary); color: #fff; }
    .btn-refresh:hover { background: #0369a1; }
    .btn-cancel { background: transparent; color: #ef4444; border: 1px solid #fecaca; }
    .btn-cancel:hover { background: #fef2f2; }
    .footer { font-size: 11px; color: #94a3b8; margin-top: 24px; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="user-pill">
      ${user.picture_url ? `<img src="${escapeHtml(user.picture_url)}">` : ""}
      <span>${escapeHtml(user.display_name || "ผู้ใช้ไลน์")}</span>
    </div>

    <div class="icon-badge">⏳</div>
    <h2>รอผู้ดูแล (Admin) อนุมัติ</h2>
    <div><span class="bed-tag">เตียง: ${escapeHtml(bedId)}</span></div>

    <p>
      ระบบได้ส่งคำขอติดตามเตียงไปยังผู้ดูแลเรียบร้อยแล้ว<br>
      เพื่อความปลอดภัยและความเป็นส่วนตัวของผู้ป่วย กรุณารอผู้ดูแลตรวจสอบและอนุมัติ<br><br>
      <strong>เมื่อได้รับการอนุมัติแล้ว ระบบจะส่งข้อความแจ้งเตือนเข้าทาง LINE OA ทันทีครับ</strong>
    </p>

    <div class="btn-row">
      <button type="button" class="btn btn-refresh" onclick="location.reload()">🔄 ตรวจสอบสถานะอีกครั้ง</button>
      <form method="post" action="/unbind" style="margin:0;" onsubmit="return confirm('ต้องการยกเลิกคำขอผูกเตียงนี้ใช่หรือไม่?');">
        <button type="submit" class="btn btn-cancel">ยกเลิกคำขอ / เปลี่ยนเตียง</button>
      </form>
    </div>
  </div>

  <div class="footer">
    Quiet Health — ระบบเฝ้าระวังเบื้องต้น ไม่ใช่เครื่องมือแพทย์ (ฉุกเฉินโทร 1669)
  </div>
</body>
</html>`;
}

function familyBedViewHtml(user, bedId, nickname, env) {
  const broker = {
    url: env.MQTT_WSS_URL || "",
    username: env.MQTT_USERNAME || "",
    password: env.MQTT_PASSWORD || "",
  };
  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
  <title>${escapeHtml(nickname || bedId)} — Quiet Health</title>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
  <script src="/dash/mqtt.min.js"></script>
  <style>
    :root {
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --primary: #0284c7;
      --success: #10b981;
      --danger: #ef4444;
      --warning: #f59e0b;
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    body {
      font-family: "Noto Sans Thai", "Inter", system-ui, sans-serif;
      background: var(--bg);
      color: var(--text);
      margin: 0;
      padding: 16px;
      padding-bottom: 40px;
    }
    .container { max-width: 480px; margin: 0 auto; }
    .header-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }
    .user-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: #e0f2fe;
      color: #0369a1;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
    }
    .user-pill img { width: 22px; height: 22px; border-radius: 50%; object-fit: cover; }
    .live-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      transition: all 0.3s;
    }
    .live-dot.dot-online {
      background: var(--success);
      box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.2);
      animation: pulse 2s infinite;
    }
    .live-dot.dot-offline {
      background: #94a3b8;
      box-shadow: none;
      animation: none;
    }
    @keyframes pulse {
      0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
      70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(16, 185, 129, 0); }
      100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
    }
    .hero-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 22px 16px;
      margin-bottom: 16px;
      box-shadow: 0 4px 6px -1px rgba(0,0,0,0.03);
      text-align: center;
    }
    .hero-title { font-size: 13px; color: var(--muted); margin: 0 0 4px; text-transform: uppercase; letter-spacing: 0.5px; }
    .occupancy-box {
      margin: 10px 0 12px;
    }
    .occupancy-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 20px;
      border-radius: 999px;
      font-size: 15px;
      font-weight: 700;
      transition: all 0.3s;
    }
    .occ-occupied {
      background: #ecfdf5;
      color: #065f46;
      border: 1.5px solid #a7f3d0;
    }
    .occ-empty {
      background: #f1f5f9;
      color: #475569;
      border: 1.5px solid #cbd5e1;
    }
    .occ-offline {
      background: #f8fafc;
      color: #94a3b8;
      border: 1.5px dashed #cbd5e1;
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      background: #f1f5f9;
      color: var(--muted);
      transition: all 0.3s;
    }
    .status-pill.status-normal { background: #dcfce7; color: #15803d; }
    .status-pill.status-empty { background: #f1f5f9; color: #64748b; }
    .status-pill.status-alert { background: #fee2e2; color: #b91c1c; }
    .metrics-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 12px;
      margin-bottom: 16px;
    }
    .metric-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 16px 10px;
      text-align: center;
      box-shadow: 0 2px 4px rgba(0,0,0,0.02);
    }
    .metric-icon { font-size: 20px; margin-bottom: 4px; }
    .metric-val {
      font-size: 24px;
      font-weight: 700;
      line-height: 1.1;
      font-family: "Inter", sans-serif;
      margin: 4px 0 2px;
    }
    .metric-unit { font-size: 11px; color: var(--muted); }
    .chart-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 18px;
      margin-bottom: 16px;
      box-shadow: 0 4px 6px -1px rgba(0,0,0,0.03);
    }
    .chart-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .chart-title { font-size: 15px; font-weight: 600; margin: 0; }
    .chart-sub { font-size: 12px; color: var(--muted); }
    .stats-row {
      display: flex;
      justify-content: space-around;
      background: #f8fafc;
      border-radius: 12px;
      padding: 10px;
      margin-top: 12px;
      font-size: 12px;
    }
    .stats-item span { font-weight: 700; color: var(--text); }
    .action-row {
      display: flex;
      gap: 10px;
      margin-top: 20px;
    }
    .btn-action {
      flex: 1;
      padding: 12px;
      border-radius: 12px;
      font-size: 13px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: #fff;
      color: var(--muted);
      cursor: pointer;
      text-align: center;
      text-decoration: none;
    }
    .btn-action:hover { background: #f8fafc; color: var(--text); }
    .footer-note {
      text-align: center;
      font-size: 12px;
      color: var(--muted);
      line-height: 1.6;
      margin-top: 24px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header-bar">
      <div class="user-pill">
        ${user.picture_url ? `<img src="${escapeHtml(user.picture_url)}">` : ""}
        <span>${escapeHtml(user.display_name || "ผู้ดูแล")}</span>
        <a href="/logout" style="color:var(--muted);text-decoration:none;font-size:11px;margin-left:4px" title="ออกจากระบบ">✕</a>
      </div>
      <div style="font-size: 12px; color: var(--muted); display: flex; align-items: center; gap: 6px;">
        <span class="live-dot dot-offline" id="liveDot"></span>
        <span id="liveStatusText">รอเชื่อมต่อ...</span>
      </div>
    </div>

    <div class="hero-card">
      <div class="hero-title">สถานะเตียง</div>
      <div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:2px;">
        <span id="bedNicknameText" style="font-size:24px;font-weight:700;color:var(--text);">${escapeHtml(nickname || bedId)}</span>
        <button type="button" onclick="editBedNickname()" title="ตั้งชื่อเรียกเตียง" style="background:#f1f5f9;border:1px solid #cbd5e1;cursor:pointer;font-size:12px;padding:3px 8px;border-radius:6px;color:#475569;">✏️ ตั้งชื่อ</button>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">
        รหัสเครื่อง (Credential): <code style="background:#f8fafc;border:1px solid #e2e8f0;padding:2px 6px;border-radius:4px;color:var(--primary);font-weight:600;">${escapeHtml(bedId)}</code>
      </div>
      
      <div class="occupancy-box">
        <div id="occupancyBadge" class="occupancy-pill occ-offline">
          <span id="occupancyIcon">⚪</span>
          <span id="occupancyText">ไม่มีสัญญาณ (เครื่องออฟไลน์)</span>
        </div>
      </div>

      <div>
        <span class="status-pill status-empty" id="mainStatusPill">
          <span>●</span> <span id="mainStatusText">รอสัญญาณจากเครื่อง...</span>
        </span>
      </div>
      <div style="font-size: 12px; color: var(--muted); margin-top: 10px;" id="lastUpdateText">ยังไม่ได้รับสัญญาณจากเครื่องเตียง (ตรวจเช็คปลั๊ก/WiFi)</div>
    </div>
      <div style="font-size: 12px; color: var(--muted); margin-top: 10px;" id="lastUpdateText">ยังไม่ได้รับสัญญาณจากเครื่องเตียง (ตรวจเช็คปลั๊ก/WiFi)</div>
    </div>

    <div class="metrics-grid">
      <div class="metric-card">
        <div class="metric-icon">❤️</div>
        <div class="metric-val" id="val-hr" style="color: #ef4444;">—</div>
        <div class="metric-unit">หัวใจ (BPM)</div>
      </div>
      <div class="metric-card">
        <div class="metric-icon">🫁</div>
        <div class="metric-val" id="val-br" style="color: #0284c7;">—</div>
        <div class="metric-unit">หายใจ (ครั้ง/น.)</div>
      </div>
      <div class="metric-card">
        <div class="metric-icon">🌡️</div>
        <div class="metric-val" id="val-temp" style="color: #f59e0b;">—</div>
        <div class="metric-unit">ความร้อน (°C)</div>
      </div>
    </div>

    <div class="chart-card">
      <div class="chart-header">
        <div>
          <div class="chart-title">ชีพจรย้อนหลัง 24 ชั่วโมง</div>
          <div class="chart-sub">บันทึกเฉลี่ยทุก 1 นาที</div>
        </div>
      </div>
      <div style="position: relative; height: 180px; width: 100%;">
        <canvas id="trendChart"></canvas>
      </div>
      <div class="stats-row">
        <div class="stats-item">ต่ำสุด: <span id="stat-min">—</span></div>
        <div class="stats-item">เฉลี่ย: <span id="stat-avg">—</span></div>
        <div class="stats-item">สูงสุด: <span id="stat-max">—</span></div>
      </div>
    </div>

    <div class="action-row">
      <button type="button" class="btn-action" onclick="loadHistory()">🔄 รีเฟรชกราฟ</button>
      <form method="post" action="/unbind" style="flex:1; margin:0;" onsubmit="return confirm('ต้องการยกเลิกผูกเตียงนี้ใช่หรือไม่?');">
        <button type="submit" class="btn-action" style="color:#ef4444; width:100%;">สลับ / เปลี่ยนเตียง</button>
      </form>
    </div>

    <div class="footer-note">
      Quiet Health เป็นระบบเฝ้าระวังเบื้องต้น <strong>ไม่ใช่เครื่องมือแพทย์</strong><br>
      หากพบผู้ป่วยมีอาการวิกฤต กรุณาติดต่อแพทย์หรือโทรสายด่วนฉุกเฉิน <strong>1669</strong> ทันที
    </div>
  </div>

  <script>
    const BED_ID = ${JSON.stringify(bedId)};
    const BROKER = ${JSON.stringify(broker)};
    let chartInstance = null;
    let lastPacketTime = 0;

    function setOffline(msg) {
      document.getElementById('liveDot').className = 'live-dot dot-offline';
      document.getElementById('liveStatusText').textContent = 'ออฟไลน์';

      const occBadge = document.getElementById('occupancyBadge');
      occBadge.className = 'occupancy-pill occ-offline';
      document.getElementById('occupancyIcon').textContent = '⚪';
      document.getElementById('occupancyText').textContent = 'ไม่มีสัญญาณ (เครื่องออฟไลน์)';

      const pill = document.getElementById('mainStatusPill');
      pill.className = 'status-pill status-empty';
      document.getElementById('mainStatusText').textContent = 'ขาดการติดต่อ';

      document.getElementById('val-hr').textContent = '—';
      document.getElementById('val-br').textContent = '—';
      document.getElementById('val-temp').textContent = '—';
      document.getElementById('lastUpdateText').textContent = msg || 'ไม่พบสัญญาณจากเครื่องเตียง (ตรวจเช็คปลั๊กหรือ Wi-Fi)';
    }

    function updateLive(data) {
      if (!Array.isArray(data)) return;
      lastPacketTime = Date.now();

      const presence = data[0];
      const hr = data[2];
      const br = data[3];
      const mlxOk = data[5];
      const tRoi = data[9];

      document.getElementById('liveDot').className = 'live-dot dot-online';
      document.getElementById('liveStatusText').textContent = 'สด (ออนไลน์)';

      const occBadge = document.getElementById('occupancyBadge');
      const occIcon = document.getElementById('occupancyIcon');
      const occText = document.getElementById('occupancyText');

      const pill = document.getElementById('mainStatusPill');
      const text = document.getElementById('mainStatusText');

      if (presence === 0) {
        occBadge.className = 'occupancy-pill occ-empty';
        occIcon.textContent = '🛏️';
        occText.textContent = 'เตียงว่าง (ไม่มีคนอยู่)';

        pill.className = 'status-pill status-empty';
        text.textContent = 'เตียงว่าง';

        document.getElementById('val-hr').textContent = '—';
        document.getElementById('val-br').textContent = '—';
      } else {
        occBadge.className = 'occupancy-pill occ-occupied';
        occIcon.textContent = '🛌';
        occText.textContent = 'มีคนอยู่บนเตียง';

        pill.className = 'status-pill status-normal';
        text.textContent = 'สัญญาณปกติ';

        document.getElementById('val-hr').textContent = hr > 0 ? Math.round(hr) : 'กำลังจับชีพจร...';
        document.getElementById('val-br').textContent = br > 0 ? Math.round(br) : 'กำลังจับจังหวะ...';
      }

      document.getElementById('val-temp').textContent = mlxOk && tRoi > 0 ? tRoi.toFixed(1) : '—';
      document.getElementById('lastUpdateText').textContent = 'ข้อมูลสด: ' + new Date().toLocaleTimeString('th-TH');
    }

    // Watchdog check every 2 seconds
    setInterval(() => {
      if (lastPacketTime > 0 && (Date.now() - lastPacketTime > 8000)) {
        setOffline('ขาดสัญญาณจากเครื่องเกิน 8 วินาที (ออฟไลน์)');
      }
    }, 2000);

    async function loadHistory() {
      try {
        const res = await fetch('/api/vitals/history?bed_id=' + encodeURIComponent(BED_ID) + '&hours=24');
        const data = await res.json();
        if (!data.ok || !data.history) return;
        renderChart(data.history);
      } catch (err) {
        console.error('History load err:', err);
      }
    }

    function renderChart(history) {
      const labels = [];
      const hrValues = [];
      let min = 999, max = 0, sum = 0, count = 0;

      history.forEach(row => {
        if (row.hr_avg && row.hr_avg > 0) {
          const d = new Date(row.recorded_at);
          labels.push(d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0'));
          hrValues.push(Math.round(row.hr_avg));
          min = Math.min(min, row.hr_avg);
          max = Math.max(max, row.hr_avg);
          sum += row.hr_avg;
          count++;
        }
      });

      if (count > 0) {
        document.getElementById('stat-min').textContent = Math.round(min) + ' BPM';
        document.getElementById('stat-avg').textContent = Math.round(sum / count) + ' BPM';
        document.getElementById('stat-max').textContent = Math.round(max) + ' BPM';
      }

      const ctx = document.getElementById('trendChart').getContext('2d');
      if (chartInstance) chartInstance.destroy();

      chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
          labels: labels.length ? labels : ['ไม่มีข้อมูล'],
          datasets: [{
            label: 'ชีพจรเฉลี่ย (BPM)',
            data: hrValues.length ? hrValues : [0],
            borderColor: '#0284c7',
            backgroundColor: 'rgba(2, 132, 199, 0.08)',
            borderWidth: 2,
            pointRadius: labels.length > 50 ? 0 : 2,
            tension: 0.3,
            fill: true
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false }, ticks: { maxTicksLimit: 6, font: { size: 10 } } },
            y: { grid: { color: '#f1f5f9' }, min: 40, max: 140, ticks: { font: { size: 10 } } }
          }
        }
      });
    }

    // Connect MQTT if broker available
    if (typeof mqtt !== 'undefined' && BROKER && BROKER.url) {
      try {
        const client = mqtt.connect(BROKER.url, {
          username: BROKER.username,
          password: BROKER.password,
          clientId: 'family-' + Math.random().toString(16).slice(2, 8),
          clean: true,
          reconnectPeriod: 3000
        });
        client.on('connect', () => {
          client.subscribe('health/' + BED_ID + '/vitals');
          client.subscribe('health/' + BED_ID + '/status');
        });
        client.on('message', (topic, payload) => {
          try {
            const data = JSON.parse(payload.toString());
            if (topic.endsWith('/vitals')) updateLive(data);
          } catch (e) {}
        });
      } catch (e) {
        console.warn('MQTT err:', e);
      }
    }

    function editBedNickname() {
      const current = document.getElementById('bedNicknameText').textContent.trim();
      const next = prompt('ตั้งชื่อเรียกเตียงนี้สำหรับคุณ (เช่น เตียงคุณพ่อ, เตียงคุณยาย):', current);
      if (next === null) return;
      const clean = next.trim();
      fetch('/api/bed/nickname', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bed_id: BED_ID, nickname: clean })
      }).then(r => r.json()).then(data => {
        if (data.ok) {
          document.getElementById('bedNicknameText').textContent = clean || BED_ID;
        }
      }).catch(e => console.error(e));
    }

    loadHistory();
    setInterval(loadHistory, 60000);
  </script>
</body>
</html>`;
}

function msgHtml(msg) {
  return shell("Quiet Health", `<p style="font-size:15px;color:#334155">${msg}</p><p><a href="/">กลับหน้าหลัก</a></p>`);
}

async function handleLineWebhook(request, env) {
  const body = await request.json().catch(() => ({}));
  const events = body.events || [];
  const boards = await listBoards(env);

  for (const ev of events) {
    const userId = ev.source && ev.source.userId;
    const replyToken = ev.replyToken;
    if (!userId) continue;

    // Fetch user profile from LINE if token is available
    let displayName = "ผู้ดูแล";
    let pictureUrl = "";
    if (env.LINE_CHANNEL_ACCESS_TOKEN) {
      try {
        const profRes = await fetch("https://api.line.me/v2/bot/profile/" + userId, {
          headers: { Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN },
        });
        if (profRes.ok) {
          const prof = await profRes.json();
          displayName = prof.displayName || displayName;
          pictureUrl = prof.pictureUrl || "";
        }
      } catch (e) {}
    }

    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO users (user_id, display_name, picture_url, is_admin, created_at)
       VALUES (?, ?, ?, 0, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         display_name = excluded.display_name,
         picture_url = excluded.picture_url`
    ).bind(userId, displayName, pictureUrl, now).run();

    if (ev.type === "message" && ev.message && ev.message.type === "text") {
      const rawText = String(ev.message.text || "").trim();
      const match = rawText.match(/bed-\d+/i) || rawText.match(/([a-zA-Z0-9_-]{3,20})/);
      const possibleBed = match ? normalizeBed(match[0]) : "";

      if (possibleBed && boards.includes(possibleBed)) {
        await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(userId).run();
        await env.DB.prepare(
          "INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname) VALUES (?, ?, ?, 'approved', '')"
        ).bind(userId, possibleBed, now).run();

        if (replyToken && env.LINE_CHANNEL_ACCESS_TOKEN) {
          await fetch("https://api.line.me/v2/bot/message/reply", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
            },
            body: JSON.stringify({
              replyToken,
              messages: [
                {
                  type: "text",
                  text: `✅ ผูกเตียง ${possibleBed} สำเร็จเรียบร้อยแล้วครับ!\n\nระบบจะส่งการแจ้งเตือนฉุกเฉินมาที่ห้องแชทนี้ทันทีเมื่อชีพจรหรืออุณหภูมิผิดปกติ\n\n👉 เปิดดูเตียงสด: https://quiet-health.pakiyhm.workers.dev/`,
                },
              ],
            }),
          });
        }
      } else if (replyToken && env.LINE_CHANNEL_ACCESS_TOKEN) {
        const available = boards.length ? boards.join(", ") : "bed-01";
        await fetch("https://api.line.me/v2/bot/message/reply", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
          },
          body: JSON.stringify({
            replyToken,
            messages: [
              {
                type: "text",
                text: `👋 สวัสดีครับคุณ ${displayName}\n\nพิมพ์รหัสเตียง เช่น "${available}" เพื่อผูกรับการแจ้งเตือนฉุกเฉินได้ทันทีครับ`,
              },
            ],
          }),
        });
      }
    } else if (ev.type === "follow" && replyToken && env.LINE_CHANNEL_ACCESS_TOKEN) {
      const available = boards.length ? boards.join(", ") : "bed-01";
      await fetch("https://api.line.me/v2/bot/message/reply", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
        },
        body: JSON.stringify({
          replyToken,
          messages: [
            {
              type: "text",
              text: `👋 สวัสดีครับ ยินดีต้อนรับสู่ Quiet Health\n\nพิมพ์รหัสเตียง เช่น "${available}" เพื่อรับการแจ้งเตือนฉุกเฉินได้ทันทีครับ`,
            },
          ],
        }),
      });
    }
  }
  return new Response("OK", { status: 200 });
}
