const FAMILY_COOKIE = "qh_uid";
const ADMIN_COOKIE = "qh_admin";

let schemaChecked = false;

export default {
  async fetch(request, env, ctx) {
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
        return handleLineWebhook(request, env, ctx);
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
      if ((request.method === "GET" || request.method === "POST") && url.pathname === "/unbind") {
        return handleUnbind(request, env);
      }
      if (request.method === "GET" && (url.pathname === "/simulator" || url.pathname === "/sim")) {
        return handleSimulatorPage(request, env);
      }
      if (request.method === "POST" && url.pathname === "/api/bed/live") {
        return handlePostBedLive(request, env);
      }
      if (request.method === "GET" && url.pathname === "/api/bed/live") {
        return handleGetBedLive(request, env, url);
      }
      if (request.method === "GET" && url.pathname === "/api/vitals/history") {
        return handleGetVitalsHistory(request, env, url);
      }
      if (request.method === "GET" && url.pathname === "/api/bed/ai-summary") {
        return handleGetAiSummary(request, env, url);
      }
      if (request.method === "GET" && url.pathname === "/api/line/bot-info") {
        return handleGetLineBotInfo(env);
      }
      if (request.method === "POST" && url.pathname === "/api/sim/seed") {
        return handleSimSeed(request, env);
      }
      if (request.method === "POST" && url.pathname === "/api/sim/clear") {
        return handleSimClear(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/api/line/setup-richmenu") {
        return handleSetupLineRichMenu(request, env);
      }
      if (request.method === "POST" && url.pathname === "/api/bed/nickname") {
        return handleUpdateNickname(request, env);
      }
      if (request.method === "GET" && (url.pathname === "/api/bed/config" || url.pathname === "/admin/api/bed/config")) {
        return handleGetBedConfig(request, env, url);
      }
      if (request.method === "POST" && (url.pathname === "/admin/api/bed/config" || url.pathname === "/api/bed/config")) {
        return handleSaveBedConfig(request, env);
      }
      if (request.method === "POST" && url.pathname === "/admin/api/bed/fsm-reset") {
        return handleResetBedFsm(request, env);
      }
      if (request.method === "GET" && url.pathname === "/admin/api/bed/logs") {
        return handleGetBedLogs(request, env, url);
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
        is_alert INTEGER NOT NULL DEFAULT 0,
        motion_avg REAL NOT NULL DEFAULT 0,
        sleep_state TEXT NOT NULL DEFAULT 'calm'
      )`
    ).run();
    try {
      await env.DB.prepare("ALTER TABLE vitals_history ADD COLUMN motion_avg REAL NOT NULL DEFAULT 0").run();
    } catch (e) {}
    try {
      await env.DB.prepare("ALTER TABLE vitals_history ADD COLUMN sleep_state TEXT NOT NULL DEFAULT 'calm'").run();
    } catch (e) {}
    try {
      await env.DB.prepare("ALTER TABLE vitals_history ADD COLUMN x_avg REAL NOT NULL DEFAULT 0").run();
    } catch (e) {}
    try {
      await env.DB.prepare("ALTER TABLE vitals_history ADD COLUMN y_avg REAL NOT NULL DEFAULT 0").run();
    } catch (e) {}
    try {
      await env.DB.prepare("ALTER TABLE vitals_history ADD COLUMN xy_shift REAL NOT NULL DEFAULT 0").run();
    } catch (e) {}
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
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS bed_configs (
        bed_id TEXT PRIMARY KEY,
        hr_min REAL NOT NULL DEFAULT 45,
        hr_max REAL NOT NULL DEFAULT 120,
        temp_min REAL NOT NULL DEFAULT 28.0,
        temp_max REAL NOT NULL DEFAULT 38.5,
        breath_min REAL NOT NULL DEFAULT 8,
        breath_max REAL NOT NULL DEFAULT 28,
        verify_count INTEGER NOT NULL DEFAULT 5,
        verify_sec INTEGER NOT NULL DEFAULT 10,
        line_repeat_sec INTEGER NOT NULL DEFAULT 60,
        hr_offset REAL NOT NULL DEFAULT 0.0,
        temp_offset REAL NOT NULL DEFAULT 0.0,
        breath_offset REAL NOT NULL DEFAULT 0.0,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      )`
    ).run();
    try {
      await env.DB.prepare("ALTER TABLE bed_configs ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1").run();
    } catch (e) {}
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS bed_live (
        bed_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'offline',
        vitals TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        sender_id TEXT NOT NULL DEFAULT '',
        is_abnormal INTEGER NOT NULL DEFAULT 0
      )`
    ).run();
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS bed_fsm (
        bed_id TEXT PRIMARY KEY,
        state TEXT NOT NULL DEFAULT 'NORMAL',
        abnormal_count INTEGER NOT NULL DEFAULT 0,
        entered_ms INTEGER NOT NULL DEFAULT 0,
        last_line_ms INTEGER NOT NULL DEFAULT 0,
        line_n INTEGER NOT NULL DEFAULT 0,
        last_reasons TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL DEFAULT 0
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
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, no-cache, must-revalidate",
    },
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
  const action = url.searchParams.get("action");
  const user = await requireFamily(request, env);
  if (!user) {
    if (qBed) {
      return redirectLogin(env, qBed);
    }
    return page(familyHomeHtml());
  }

  // If user scanned QR code (?bed=...) and is logged in:
  if (qBed && action !== "add") {
    const boards = await listBoards(env);
    if (boards.includes(qBed)) {
      const now = new Date().toISOString();
      await env.DB.prepare(
        "INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname) VALUES (?, ?, ?, 'approved', '') ON CONFLICT(user_id, bed_id) DO NOTHING"
      )
        .bind(user.user_id, qBed, now)
        .run();
    }
  }

  const boards = await listBoards(env);
  if (!boards.length) {
    return page(msgHtml("ยังไม่มีเครื่องในระบบ ให้คนติดตั้งเสียบปลั๊กแล้วกดเพิ่มเครื่องในจอดูแลก่อน"));
  }

  // If user clicked "Add new bed"
  if (action === "add") {
    return page(bindHtml(user.display_name, boards, "", true));
  }

  // Fetch ALL subscriptions for this user
  const subsRes = await env.DB.prepare(
    "SELECT bed_id, status, nickname FROM subscriptions WHERE user_id = ? ORDER BY created_at ASC"
  )
    .bind(user.user_id)
    .all();
  const subs = subsRes.results || [];

  if (!subs.length) {
    return page(bindHtml(user.display_name, boards));
  }

  // Determine active bed: from query param or the first bed
  let activeBedId = qBed && subs.some((s) => s.bed_id === qBed) ? qBed : subs[0].bed_id;
  const activeSub = subs.find((s) => s.bed_id === activeBedId) || subs[0];

  // Fetch bed config for active bed (to get calibration offsets)
  const cfg = await getBedConfig(env, activeBedId);

  return page(familyBedViewHtml(user, activeSub.bed_id, activeSub.nickname || "", env, subs, cfg));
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
  let targetRedirect = "/";
  if (state.startsWith("bind:")) {
    const autoBed = normalizeBed(state.slice(5));
    if (autoBed) {
      const boards = await listBoards(env);
      if (boards.includes(autoBed)) {
        await env.DB.prepare(
          "INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname) VALUES (?, ?, ?, 'approved', '') ON CONFLICT(user_id, bed_id) DO NOTHING"
        )
          .bind(me.userId, autoBed, now)
          .run();
        targetRedirect = `/?bed=${autoBed}`;
      }
    }
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: targetRedirect,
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
    return page(bindHtml(user.display_name, boards, "ไม่พบรหัสเครื่อง (Credential) นี้ กรุณาตรวจสอบรหัสบนตัวเครื่องหรือสแกน QR Code ประจำเครื่อง", true));
  }
  const now = new Date().toISOString();

  // Device Credential Match -> Multi-bed supported: DO NOT delete other beds!
  await env.DB.prepare(
    `INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname)
     VALUES (?, ?, ?, 'approved', ?)
     ON CONFLICT(user_id, bed_id) DO UPDATE SET nickname = excluded.nickname`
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
    `✅ เชื่อมต่อเตียง [${bedLabel}] เรียบร้อยแล้ว!\n\nแตะเมนูใน LINE หรือคลิกลิงก์ด้านล่างเพื่อเปิดดูสดได้ทันที:\n👉 ${baseUrl}/?bed=${bed}`
  );

  return Response.redirect(new URL(`/?bed=${bed}`, request.url).toString(), 302);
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
  const url = new URL(request.url);
  const bed = normalizeBed(url.searchParams.get("bed") || url.searchParams.get("bed_id"));
  if (bed) {
    await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ? AND bed_id = ?").bind(user.user_id, bed).run();
  } else {
    await env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(user.user_id).run();
  }
  return Response.redirect(new URL("/", request.url).origin + "/", 302);
}

async function getBedConfig(env, bedId) {
  const defaults = {
    bed_id: bedId,
    enabled: 1,
    hr_min: 45,
    hr_max: 120,
    temp_min: 28.0,
    temp_max: 38.5,
    breath_min: 8,
    breath_max: 28,
    verify_count: 5,
    verify_sec: 10,
    line_repeat_sec: 60,
    hr_offset: 0.0,
    temp_offset: 0.0,
    breath_offset: 0.0,
  };
  try {
    const row = await env.DB.prepare("SELECT * FROM bed_configs WHERE bed_id = ?").bind(bedId).first();
    return row ? { ...defaults, ...row, enabled: row.enabled === 0 ? 0 : 1 } : defaults;
  } catch (err) {
    return defaults;
  }
}

function numOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

async function saveBedConfig(env, cfg) {
  const now = new Date().toISOString();
  const enabledVal = cfg.enabled === 0 || cfg.enabled === false || cfg.enabled === "0" ? 0 : 1;
  await env.DB.prepare(
    `INSERT INTO bed_configs (
      bed_id, hr_min, hr_max, temp_min, temp_max, breath_min, breath_max,
      verify_count, verify_sec, line_repeat_sec, hr_offset, temp_offset, breath_offset, enabled, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(bed_id) DO UPDATE SET
      hr_min = excluded.hr_min,
      hr_max = excluded.hr_max,
      temp_min = excluded.temp_min,
      temp_max = excluded.temp_max,
      breath_min = excluded.breath_min,
      breath_max = excluded.breath_max,
      verify_count = excluded.verify_count,
      verify_sec = excluded.verify_sec,
      line_repeat_sec = excluded.line_repeat_sec,
      hr_offset = excluded.hr_offset,
      temp_offset = excluded.temp_offset,
      breath_offset = excluded.breath_offset,
      enabled = excluded.enabled,
      updated_at = excluded.updated_at`
  ).bind(
    cfg.bed_id,
    Math.max(20, numOr(cfg.hr_min, 45)),
    Math.max(30, numOr(cfg.hr_max, 120)),
    numOr(cfg.temp_min, 28.0),
    numOr(cfg.temp_max, 38.5),
    Math.max(1, numOr(cfg.breath_min, 8)),
    Math.max(5, numOr(cfg.breath_max, 28)),
    Math.max(1, Math.round(numOr(cfg.verify_count, 5))),
    Math.max(1, Math.round(numOr(cfg.verify_sec, 10))),
    Math.max(0, Math.round(numOr(cfg.line_repeat_sec, 60))),
    Number(numOr(cfg.hr_offset, 0.0).toFixed(1)),
    Number(numOr(cfg.temp_offset, 0.0).toFixed(1)),
    Number(numOr(cfg.breath_offset, 0.0).toFixed(1)),
    enabledVal,
    now
  ).run();
}

async function handleGetBedConfig(request, env, url) {
  const bedId = normalizeBed(url.searchParams.get("bed_id"));
  if (!bedId) return json({ error: "missing bed_id" }, 400);
  const cfg = await getBedConfig(env, bedId);
  return json({ ok: true, config: cfg });
}

async function handleSaveBedConfig(request, env) {
  const isAdm = (await isAdmin(request, env)) || 
                (request.headers.get("x-admin-key") && request.headers.get("x-admin-key") === env.ADMIN_PASS) ||
                (request.headers.get("x-alert-key") && request.headers.get("x-alert-key") === (env.ALERT_HOOK_KEY || "ab327effd06e6f751bed1a67ffa94e31"));
  if (!isAdm) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const bedId = normalizeBed(body.bed_id || body.device_id || body.id);
  if (!bedId) return json({ error: "missing bed_id" }, 400);
  body.bed_id = bedId;
  await saveBedConfig(env, body);
  // Reset any pending or disabled alert streak so newly saved thresholds/offsets evaluate cleanly
  try {
    if (body.enabled === 0 || body.enabled === false || body.reset_fsm) {
      await env.DB.prepare(
        "UPDATE bed_fsm SET state = 'NORMAL', abnormal_count = 0, last_reasons = '', updated_at = ? WHERE bed_id = ?"
      ).bind(Date.now(), bedId).run();
    } else {
      await env.DB.prepare(
        "UPDATE bed_fsm SET state = 'NORMAL', abnormal_count = 0, updated_at = ? WHERE bed_id = ? AND state = 'PENDING'"
      ).bind(Date.now(), bedId).run();
    }
  } catch (e) {}
  return json({ ok: true, config: await getBedConfig(env, bedId) });
}

async function handleResetBedFsm(request, env) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const body = await request.json().catch(() => ({}));
  const bedId = normalizeBed(body.bed_id);
  if (!bedId) return json({ error: "missing bed_id" }, 400);
  await env.DB.prepare(
    `INSERT INTO bed_fsm (bed_id, state, abnormal_count, entered_ms, last_line_ms, line_n, last_reasons, updated_at)
     VALUES (?, 'NORMAL', 0, 0, 0, 0, '', ?)
     ON CONFLICT(bed_id) DO UPDATE SET
       state = 'NORMAL', abnormal_count = 0, entered_ms = 0, last_reasons = '', updated_at = excluded.updated_at`
  ).bind(bedId, Date.now()).run();
  return json({ ok: true, bed_id: bedId, state: "NORMAL" });
}

let lineBotInfoCache = { ts: 0, data: null };

async function handleGetLineBotInfo(env) {
  const now = Date.now();
  if (lineBotInfoCache.data && now - lineBotInfoCache.ts < 10 * 60 * 1000) {
    return json(lineBotInfoCache.data, 200);
  }
  const token = (env.LINE_CHANNEL_ACCESS_TOKEN || "").trim();
  if (!token) {
    return json({ ok: false, error: "LINE_CHANNEL_ACCESS_TOKEN not configured" }, 200);
  }
  try {
    const res = await fetch("https://api.line.me/v2/bot/info", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      return json({ ok: false, status: res.status, error: d.message || "LINE API error" }, 200);
    }
    const basicId = d.basicId || "";
    const out = {
      ok: true,
      displayName: d.displayName || "Passive Health",
      basicId,
      addUrl: basicId ? `https://line.me/R/ti/p/${encodeURIComponent(basicId)}` : "",
    };
    lineBotInfoCache = { ts: now, data: out };
    return json(out, 200);
  } catch (e) {
    return json({ ok: false, error: String(e) }, 200);
  }
}

async function handleGetVitalsHistory(request, env, url) {
  const bedId = normalizeBed(url.searchParams.get("bed_id"));
  if (!bedId) {
    return json({ error: "missing bed_id" }, 400);
  }
  const daysParam = parseInt(url.searchParams.get("days") || "", 10);
  const rawHours = Number.isFinite(daysParam) && daysParam > 0
    ? daysParam * 24
    : parseInt(url.searchParams.get("hours") || "24", 10);
  const hours = Math.min(720, Math.max(1, Number.isFinite(rawHours) ? rawHours : 24));
  const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  const rows = await env.DB.prepare(
    `SELECT recorded_at, hr_avg, hr_min, hr_max, br_avg, br_min, br_max, temp_avg, temp_min, temp_max, presence_ratio, is_alert, motion_avg, sleep_state
     FROM vitals_history
     WHERE bed_id = ? AND recorded_at >= ?
     ORDER BY recorded_at ASC
     LIMIT 45000`
  )
    .bind(bedId, since)
    .all();
  const raw = rows.results || [];

  // Exact full-range summary computed over ALL raw 1-minute rows before downsampling
  let hrSum = 0, hrCnt = 0, hrMinAll = 999, hrMaxAll = 0;
  let brSum = 0, brCnt = 0, brMinAll = 999, brMaxAll = 0;
  let tSum = 0, tCnt = 0, tMinAll = 999, tMaxAll = 0;
  let motionSum = 0, motionCnt = 0, alertMinutes = 0, presenceMinutes = 0;
  for (const r of raw) {
    if (r.hr_avg > 0) {
      hrSum += r.hr_avg; hrCnt++;
      hrMinAll = Math.min(hrMinAll, r.hr_min > 0 ? r.hr_min : r.hr_avg);
      hrMaxAll = Math.max(hrMaxAll, r.hr_max > 0 ? r.hr_max : r.hr_avg);
    }
    if (r.br_avg > 0) {
      brSum += r.br_avg; brCnt++;
      brMinAll = Math.min(brMinAll, r.br_min > 0 ? r.br_min : r.br_avg);
      brMaxAll = Math.max(brMaxAll, r.br_max > 0 ? r.br_max : r.br_avg);
    }
    if (r.temp_avg > 0) {
      tSum += r.temp_avg; tCnt++;
      tMinAll = Math.min(tMinAll, r.temp_min > 0 ? r.temp_min : r.temp_avg);
      tMaxAll = Math.max(tMaxAll, r.temp_max > 0 ? r.temp_max : r.temp_avg);
    }
    if (r.motion_avg != null && r.motion_avg >= 0) {
      motionSum += r.motion_avg; motionCnt++;
    }
    if (r.is_alert) alertMinutes++;
    if ((r.presence_ratio == null || r.presence_ratio > 0) && (r.hr_avg > 0 || r.br_avg > 0)) {
      presenceMinutes++;
    }
  }
  const summary = {
    raw_minutes: raw.length,
    presence_minutes: presenceMinutes,
    alert_minutes: alertMinutes,
    hr_avg: hrCnt ? Math.round((hrSum / hrCnt) * 10) / 10 : null,
    hr_min: hrCnt ? Math.round(hrMinAll * 10) / 10 : null,
    hr_max: hrCnt ? Math.round(hrMaxAll * 10) / 10 : null,
    br_avg: brCnt ? Math.round((brSum / brCnt) * 10) / 10 : null,
    br_min: brCnt ? Math.round(brMinAll * 10) / 10 : null,
    br_max: brCnt ? Math.round(brMaxAll * 10) / 10 : null,
    temp_avg: tCnt ? Math.round((tSum / tCnt) * 10) / 10 : null,
    temp_min: tCnt ? Math.round(tMinAll * 10) / 10 : null,
    temp_max: tCnt ? Math.round(tMaxAll * 10) / 10 : null,
    motion_avg: motionCnt ? Math.round((motionSum / motionCnt) * 10) / 10 : null,
  };

  let history = raw;
  // Downsample smoothly when rendering multi-day ranges with > 480 points
  if (raw.length > 480) {
    const step = Math.ceil(raw.length / 320);
    const downsampled = [];
    for (let i = 0; i < raw.length; i += step) {
      const slice = raw.slice(i, i + step);
      let sHr = 0, cHr = 0, mnHr = 999, mxHr = 0;
      let sBr = 0, cBr = 0, mnBr = 999, mxBr = 0;
      let sT = 0, cT = 0, mnT = 999, mxT = 0;
      let sM = 0, cM = 0, anyAlert = 0;
      for (const r of slice) {
        if (r.hr_avg > 0) {
          sHr += r.hr_avg; cHr++;
          mnHr = Math.min(mnHr, r.hr_min > 0 ? r.hr_min : r.hr_avg);
          mxHr = Math.max(mxHr, r.hr_max > 0 ? r.hr_max : r.hr_avg);
        }
        if (r.br_avg > 0) {
          sBr += r.br_avg; cBr++;
          mnBr = Math.min(mnBr, r.br_min > 0 ? r.br_min : r.br_avg);
          mxBr = Math.max(mxBr, r.br_max > 0 ? r.br_max : r.br_avg);
        }
        if (r.temp_avg > 0) {
          sT += r.temp_avg; cT++;
          mnT = Math.min(mnT, r.temp_min > 0 ? r.temp_min : r.temp_avg);
          mxT = Math.max(mxT, r.temp_max > 0 ? r.temp_max : r.temp_avg);
        }
        if (r.motion_avg != null) { sM += r.motion_avg; cM++; }
        if (r.is_alert) anyAlert = 1;
      }
      downsampled.push({
        recorded_at: slice[Math.floor(slice.length / 2)].recorded_at,
        hr_avg: cHr ? Math.round((sHr / cHr) * 10) / 10 : 0,
        hr_min: cHr ? Math.round(mnHr * 10) / 10 : 0,
        hr_max: cHr ? Math.round(mxHr * 10) / 10 : 0,
        br_avg: cBr ? Math.round((sBr / cBr) * 10) / 10 : 0,
        br_min: cBr ? Math.round(mnBr * 10) / 10 : 0,
        br_max: cBr ? Math.round(mxBr * 10) / 10 : 0,
        temp_avg: cT ? Math.round((sT / cT) * 10) / 10 : 0,
        temp_min: cT ? Math.round(mnT * 10) / 10 : 0,
        temp_max: cT ? Math.round(mxT * 10) / 10 : 0,
        motion_avg: cM ? Math.round((sM / cM) * 10) / 10 : 0,
        presence_ratio: slice[0].presence_ratio,
        is_alert: anyAlert,
      });
    }
    history = downsampled;
  }
  return new Response(
    JSON.stringify({ ok: true, bed_id: bedId, hours, raw_count: raw.length, count: history.length, summary, history }),
    {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store, no-cache, must-revalidate",
      },
    }
  );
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

async function handleGetBedLogs(request, env, url) {
  if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  const bedId = normalizeBed(url.searchParams.get("bed_id"));
  if (!bedId) {
    return json({ error: "missing bed_id" }, 400);
  }

  // 1. Fetch recent alerts from alert_events
  const alertsRes = await env.DB.prepare(
    `SELECT id, started_at, resolved_at, trigger_reason, peak_hr, peak_br, peak_temp, line_sent, snapshot_data
     FROM alert_events
     WHERE bed_id = ?
     ORDER BY started_at DESC
     LIMIT 50`
  ).bind(bedId).all();
  const alerts = alertsRes.results || [];

  // 2. Fetch recent 1-minute vitals from vitals_history
  const vitalsRes = await env.DB.prepare(
    `SELECT id, recorded_at, hr_avg, hr_min, hr_max, br_avg, temp_avg, presence_ratio, is_alert
     FROM vitals_history
     WHERE bed_id = ?
     ORDER BY recorded_at DESC
     LIMIT 80`
  ).bind(bedId).all();
  const history = vitalsRes.results || [];

  // 3. Targets (LINE followers)
  const targets = await targetsForBed(env, bedId);
  const targetNames = targets.map((t) => t.nickname || t.user_id);

  // 4. Threshold config for this bed
  const cfg = await getBedConfig(env, bedId);

  // 5. Build combined chronological log items
  const items = [];

  // Add Alert events
  for (const a of alerts) {
    items.push({
      type: "alert_event",
      at: new Date(a.started_at).getTime(),
      time_iso: a.started_at,
      status: a.resolved_at ? "resolved" : "alerting",
      resolved_at: a.resolved_at,
      reasons: a.trigger_reason,
      peak_hr: a.peak_hr,
      peak_br: a.peak_br,
      peak_temp: a.peak_temp,
      line_sent: a.line_sent,
      names: targetNames,
    });
  }

  // Add Minute-by-minute Vitals records
  for (const v of history) {
    const vTime = new Date(v.recorded_at).getTime();

    // Check if this minute fell inside an active alert window
    let inAlertWindow = false;
    let alertReason = "";
    for (const a of alerts) {
      const aStart = new Date(a.started_at).getTime() - 30000;
      const aEnd = a.resolved_at ? new Date(a.resolved_at).getTime() + 30000 : Infinity;
      if (vTime >= aStart && vTime <= aEnd) {
        inAlertWindow = true;
        alertReason = a.trigger_reason;
        break;
      }
    }

    const hrBad = v.hr_avg && (v.hr_avg < cfg.hr_min || v.hr_avg > cfg.hr_max);
    const tempBad = v.temp_avg && (v.temp_avg < cfg.temp_min || v.temp_avg > cfg.temp_max);
    const brBad = v.br_avg && (v.br_avg < cfg.breath_min || v.br_avg > cfg.breath_max);
    const isBad = v.is_alert === 1 || inAlertWindow || hrBad || tempBad || brBad;

    items.push({
      type: "minute_vitals",
      at: vTime,
      time_iso: v.recorded_at,
      status: isBad ? "alerting" : "normal",
      hr: v.hr_avg,
      br: v.br_avg,
      temp: v.temp_avg,
      presence: v.presence_ratio > 0.3,
      alert_reason: alertReason,
      names: targetNames,
    });
  }

  // Sort descending by time
  items.sort((a, b) => b.at - a.at);

  return json({
    ok: true,
    bed_id: bedId,
    config: cfg,
    recipients: targetNames,
    logs: items.slice(0, 100),
  });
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
  await env.DB.batch([
    env.DB.prepare("DELETE FROM subscriptions WHERE bed_id = ?").bind(bed),
    env.DB.prepare("DELETE FROM boards WHERE bed_id = ?").bind(bed),
    env.DB.prepare("DELETE FROM bed_live WHERE bed_id = ?").bind(bed),
    env.DB.prepare("DELETE FROM bed_fsm WHERE bed_id = ?").bind(bed),
    env.DB.prepare("DELETE FROM bed_configs WHERE bed_id = ?").bind(bed),
  ]);
  delete liveVitalsMemoryCache[bed];
  delete bedAggregationState[bed];
  delete bedActiveSender[bed];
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
  text += `\n\n👉 ดูเตียงคนไข้สด: ${baseUrl}/?bed=${deviceId}`;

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

  // Record into alert_events table in D1
  const nowIso = new Date().toISOString();
  if (event === "ENTER" || event === "ALERTING") {
    try {
      await env.DB.prepare(
        `INSERT INTO alert_events (bed_id, started_at, trigger_reason, peak_hr, peak_br, peak_temp, line_sent, snapshot_data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        deviceId,
        nowIso,
        payload.reasons || payload.message || "ค่าสัญญาณชีพหลุดเกณฑ์",
        num(payload.hr),
        num(payload.br),
        num(payload.temp),
        sent,
        JSON.stringify(payload)
      ).run();
    } catch (err) {
      console.error("Insert alert_events error:", err);
    }
  } else if (event === "RECOVER" || event === "NORMAL") {
    try {
      await env.DB.prepare(
        `UPDATE alert_events
         SET resolved_at = ?
         WHERE bed_id = ? AND resolved_at IS NULL`
      ).bind(nowIso, deviceId).run();
    } catch (err) {
      console.error("Resolve alert_events error:", err);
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
    `<h1>วิธีใช้ Passive Health</h1>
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
<title>Passive Health Admin</title>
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
  <div class="brand"><div class="icon">P</div><div><h1>Passive Health</h1><div style="color:#64748b;font-size:13px">จอดูแลเตียง</div></div></div>
  <p>ใส่รหัสผ่านที่ได้รับมา แล้วเข้าดูเครื่อง</p>
  ${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
  <form method="post" action="/admin/login">
    <p><input type="password" name="password" placeholder="รหัสผ่าน" required></p>
    <p><button type="submit">เข้าสู่ระบบ</button></p>
  </form>
</main></body></html>`;
}

function bindHtml(name, boards, error, canCancel = false) {
  const hint = boards.length ? boards.join(", ") : "เช่น bed-01";
  return shell(
    "เชื่อมต่อเตียงคนไข้",
    `<h1>${canCancel ? "➕ ผูกเตียงเพิ่ม" : "เชื่อมต่อเครื่องเตียง"}</h1>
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
     ${canCancel ? `<p style="text-align:center;margin-top:10px;"><a href="/" style="color:#64748b;font-size:14px;text-decoration:none;">← ยกเลิก กลับไปหน้าเตียงเดิม</a></p>` : ""}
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
  <title>รอการอนุมัติเตียง ${escapeHtml(bedId)} — Passive Health</title>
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
    Passive Health — ระบบเฝ้าระวังเบื้องต้น ไม่ใช่เครื่องมือแพทย์ (ฉุกเฉินโทร 1669)
  </div>
</body>
</html>`;
}

function familyBedViewHtml(user, bedId, nickname, env, subs = [], cfg = {}) {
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
  <title>${escapeHtml(nickname || bedId)} — Passive Health</title>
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
      margin-bottom: 12px;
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
    .bed-switcher {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding-bottom: 6px;
      margin-bottom: 14px;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: none;
    }
    .bed-switcher::-webkit-scrollbar { display: none; }
    .bed-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      background: #ffffff;
      border: 1.5px solid var(--border);
      color: var(--muted);
      text-decoration: none;
      white-space: nowrap;
      transition: all 0.2s;
    }
    .bed-tab.active {
      background: var(--primary);
      color: #ffffff;
      border-color: var(--primary);
      box-shadow: 0 4px 6px -1px rgba(2, 132, 199, 0.25);
    }
    .bed-tab.bed-add {
      background: #f0f9ff;
      color: #0369a1;
      border: 1.5px dashed #7dd3fc;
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
    .range-pills {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 4px;
      margin: 10px 0 12px;
      background: #f1f5f9;
      padding: 4px;
      border-radius: 12px;
    }
    .range-pill {
      border: none;
      background: transparent;
      color: #475569;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 2px;
      border-radius: 9px;
      cursor: pointer;
      transition: all 0.15s ease;
      font-family: inherit;
    }
    .range-pill:hover { color: #0284c7; }
    .range-pill.active {
      background: #0284c7;
      color: #ffffff;
      box-shadow: 0 2px 4px rgba(2, 132, 199, 0.25);
    }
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

    <div class="bed-switcher">
      ${(subs || []).map(s => `
        <a href="/?bed=${encodeURIComponent(s.bed_id)}" class="bed-tab ${s.bed_id === bedId ? 'active' : ''}">
          🛌 ${escapeHtml(s.nickname || s.bed_id)}
        </a>
      `).join("")}
      <a href="/?action=add" class="bed-tab bed-add">➕ เพิ่มเตียง</a>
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
          <div class="chart-title" id="chartTitle">ชีพจรย้อนหลัง 1 วัน (24 ชม.)</div>
          <div class="chart-sub" id="chartSub">บันทึกเฉลี่ยทุก 1 นาที</div>
        </div>
      </div>
      <div class="range-pills" id="rangePills" role="group" aria-label="เลือกช่วงเวลาย้อนหลัง">
        <button type="button" class="range-pill active" data-days="1" onclick="setChartDays(1)">1 วัน</button>
        <button type="button" class="range-pill" data-days="2" onclick="setChartDays(2)">2 วัน</button>
        <button type="button" class="range-pill" data-days="3" onclick="setChartDays(3)">3 วัน</button>
        <button type="button" class="range-pill" data-days="4" onclick="setChartDays(4)">4 วัน</button>
        <button type="button" class="range-pill" data-days="5" onclick="setChartDays(5)">5 วัน</button>
        <button type="button" class="range-pill" data-days="6" onclick="setChartDays(6)">6 วัน</button>
        <button type="button" class="range-pill" data-days="7" onclick="setChartDays(7)">7 วัน</button>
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
      <a href="/?action=add" class="btn-action" style="color:var(--primary); text-decoration:none;">➕ ผูกเตียงเพิ่ม</a>
      <a href="/unbind?bed=${encodeURIComponent(bedId)}" class="btn-action" style="color:#ef4444; text-decoration:none;" onclick="return confirm('ต้องการยกเลิกการติดตามเตียง [${escapeHtml(nickname || bedId)}] ใช่หรือไม่?');">🗑️ เลิกติดตามเตียงนี้</a>
    </div>

    <div class="footer-note">
      Passive Health เป็นระบบเฝ้าระวังเบื้องต้น <strong>ไม่ใช่เครื่องมือแพทย์</strong><br>
      หากพบผู้ป่วยมีอาการวิกฤต กรุณาติดต่อแพทย์หรือโทรสายด่วนฉุกเฉิน <strong>1669</strong> ทันที
    </div>
  </div>

  <script>
    const BED_ID = ${JSON.stringify(bedId)};
    const BROKER = ${JSON.stringify(broker)};
    let BED_CFG = ${JSON.stringify(cfg || {})};
    let chartInstance = null;

    // Periodically sync fresh thresholds & calibration offsets from D1 (no stale config cache)
    async function refreshBedConfig() {
      try {
        const r = await fetch('/api/bed/config?bed_id=' + encodeURIComponent(BED_ID) + '&_t=' + Date.now());
        const d = await r.json();
        if (d && d.ok && d.config) {
          BED_CFG = d.config;
        }
      } catch (e) {}
    }
    setInterval(refreshBedConfig, 15000);
    let lastPacketTime = 0;
    let lastMqttTime = 0;
    let lastStableLockTime = 0;
    let lastValidHr = 0;
    let lastValidBr = 0;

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

      const presence = Number(data[0]) || 0;
      const dist = Number(data[1]) || 0;
      const rawHr = Number(data[2]) || 0;
      const rawBr = Number(data[3]) || 0;
      const mlxOk = data[5];
      const rawTemp = Number(data[9]);

      const hrOffset = Number(BED_CFG.hr_offset) || 0;
      const brOffset = Number(BED_CFG.breath_offset) || 0;
      const tempOffset = Number(BED_CFG.temp_offset) || 0;

      const hr = (rawHr > 0 && Number.isFinite(rawHr)) ? Math.round(rawHr + hrOffset) : 0;
      const br = (rawBr > 0 && Number.isFinite(rawBr)) ? Math.round(rawBr + brOffset) : 0;
      const tRoi = (rawTemp > 0 && Number.isFinite(rawTemp)) ? (rawTemp + tempOffset) : rawTemp;
      const hasSignal = dist > 0 && (hr > 0 || br > 0);
      const trulyEmpty = dist <= 0 && hr <= 0 && br <= 0;

      // Stay occupied whenever radar sees target + HR or BR (prevents empty-bed flicker when BR briefly dips to 0)
      if (trulyEmpty) {
        lastStableLockTime = 0;
        lastValidHr = 0;
        lastValidBr = 0;
      } else if (hasSignal) {
        lastStableLockTime = Date.now();
        if (hr > 0) lastValidHr = hr;
        if (br > 0) lastValidBr = br;
      }

      const inHoldWindow = lastStableLockTime > 0 && (Date.now() - lastStableLockTime < 12000);
      const isOccupied = !trulyEmpty && (hasSignal || inHoldWindow || (presence === 1 && Number(data[4]) === 1));
      const effectiveHr = isOccupied ? (hr > 0 ? hr : lastValidHr) : 0;
      const effectiveBr = isOccupied ? (br > 0 ? br : lastValidBr) : 0;

      document.getElementById('liveDot').className = 'live-dot dot-online';
      document.getElementById('liveStatusText').textContent = 'สด (ออนไลน์)';

      const occBadge = document.getElementById('occupancyBadge');
      const occIcon = document.getElementById('occupancyIcon');
      const occText = document.getElementById('occupancyText');

      const pill = document.getElementById('mainStatusPill');
      const text = document.getElementById('mainStatusText');

      if (!isOccupied) {
        occBadge.className = 'occupancy-pill occ-empty';
        occIcon.textContent = '🛏️';
        occText.textContent = 'เตียงว่าง (ไม่มีคนอยู่)';

        pill.className = 'status-pill status-empty';
        text.textContent = 'เตียงว่าง';

        document.getElementById('val-hr').textContent = '—';
        document.getElementById('val-br').textContent = '—';
        document.getElementById('val-temp').textContent = '—';
      } else {
        occBadge.className = 'occupancy-pill occ-occupied';
        occIcon.textContent = '🛌';
        occText.textContent = effectiveHr > 0 ? 'มีคนอยู่บนเตียง' : 'พบคนอยู่หน้าเซ็นเซอร์';

        const hrMin = Number(BED_CFG.hr_min) || 45;
        const hrMax = Number(BED_CFG.hr_max) || 120;
        const tMin = Number(BED_CFG.temp_min) || 28.0;
        const tMax = Number(BED_CFG.temp_max) || 38.5;
        const brMin = Number(BED_CFG.breath_min) || 8;
        const brMax = Number(BED_CFG.breath_max) || 28;

        const hrBad = effectiveHr > 0 && (effectiveHr < hrMin || effectiveHr > hrMax);
        const brBad = effectiveBr > 0 && (effectiveBr < brMin || effectiveBr > brMax);
        const tempBad = mlxOk && tRoi > 0 && (tRoi < tMin || tRoi > tMax);

        if (hrBad || brBad || tempBad) {
          pill.className = 'status-pill status-alert';
          if (hrBad) text.textContent = '🚨 ชีพจรหลุดเกณฑ์ (' + Math.round(effectiveHr) + ' BPM)';
          else if (tempBad) text.textContent = '🚨 อุณหภูมิหลุดเกณฑ์ (' + tRoi.toFixed(1) + '°C)';
          else text.textContent = '🚨 การหายใจหลุดเกณฑ์ (' + Math.round(effectiveBr) + '/น.)';
        } else if (effectiveHr > 0) {
          pill.className = 'status-pill status-normal';
          text.textContent = 'สัญญาณปกติ';
        } else {
          pill.className = 'status-pill status-pending';
          text.textContent = 'กำลังจับชีพจร...';
        }

        document.getElementById('val-hr').textContent = effectiveHr > 0 ? Math.round(effectiveHr) : 'กำลังจับชีพจร...';
        document.getElementById('val-br').textContent = effectiveBr > 0 ? Math.round(effectiveBr) : 'กำลังจับจังหวะ...';
        document.getElementById('val-temp').textContent = mlxOk && tRoi > 0 ? tRoi.toFixed(1) : '—';

        // Real-time live point injection for trend chart if empty
        if (effectiveHr > 0 && chartInstance) {
          if (!chartInstance.data.labels.length || chartInstance.data.labels[0] === 'ไม่มีข้อมูล') {
            const nowLabel = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
            chartInstance.data.labels = [nowLabel];
            chartInstance.data.datasets[0].data = [Math.round(effectiveHr)];
            document.getElementById('stat-min').textContent = Math.round(effectiveHr) + ' BPM';
            document.getElementById('stat-avg').textContent = Math.round(effectiveHr) + ' BPM';
            document.getElementById('stat-max').textContent = Math.round(effectiveHr) + ' BPM';
            chartInstance.update();
          }
        }
      }

      document.getElementById('lastUpdateText').textContent = 'ข้อมูลสด: ' + new Date().toLocaleTimeString('th-TH');
    }

    // Watchdog check every 2 seconds (18s tolerance prevents Wi-Fi jitter flickering)
    setInterval(() => {
      if (lastPacketTime > 0 && (Date.now() - lastPacketTime > 18000)) {
        setOffline('ขาดสัญญาณจากเครื่องเกิน 18 วินาที (ออฟไลน์)');
      }
    }, 2000);

    // Dual-Path Edge Cloud Live Sync (Cloudflare Worker + MQTT)
    async function syncCloudLive() {
      try {
        const res = await fetch('/api/bed/live?bed_id=' + encodeURIComponent(BED_ID) + '&_t=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data.ok) {
          if (data.status === 'online' && Array.isArray(data.vitals)) {
            // Use HTTP fallback seamlessly whenever MQTT has paused > 2s
            if (Date.now() - lastMqttTime > 2000) {
              updateLive(data.vitals);
            }
          } else if (data.status === 'offline') {
            // Never override active MQTT stream with offline
            if (!lastPacketTime || (Date.now() - lastPacketTime > 18000)) {
              setOffline('เครื่องส่งสัญญาณแจ้งปิดเครื่อง (ออฟไลน์)');
            }
          }
        }
      } catch (e) {}
    }
    setInterval(syncCloudLive, 1500);
    syncCloudLive();

    let selectedDays = 1;
    let historyRetryTimer = null;

    function setChartDays(days) {
      selectedDays = Math.min(7, Math.max(1, parseInt(days, 10) || 1));
      document.querySelectorAll('#rangePills .range-pill').forEach(btn => {
        btn.classList.toggle('active', Number(btn.dataset.days) === selectedDays);
      });
      const titleEl = document.getElementById('chartTitle');
      if (titleEl) {
        titleEl.textContent = selectedDays === 1
          ? 'ชีพจรย้อนหลัง 1 วัน (24 ชม.)'
          : 'ชีพจรย้อนหลัง ' + selectedDays + ' วัน';
      }
      loadHistory();
    }

    async function loadHistory() {
      if (historyRetryTimer) {
        clearTimeout(historyRetryTimer);
        historyRetryTimer = null;
      }
      const hours = selectedDays * 24;
      try {
        const res = await fetch('/api/vitals/history?bed_id=' + encodeURIComponent(BED_ID) + '&hours=' + hours + '&_t=' + Date.now());
        const data = await res.json();
        if (!data.ok || !data.history) return;
        renderChart(data.history, data.raw_count || data.history.length);
        if (data.history.length === 0 && selectedDays === 1) {
          historyRetryTimer = setTimeout(loadHistory, 5000);
        }
      } catch (err) {
        console.error('History load err:', err);
      }
    }

    function renderChart(history, rawCount) {
      const labels = [];
      const hrValues = [];
      const validRows = [];
      let min = 999, max = 0, sum = 0, count = 0;

      history.forEach(row => {
        if (row.hr_avg && row.hr_avg > 0) {
          const d = new Date(row.recorded_at);
          const hhmm = d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
          if (selectedDays > 1) {
            const dd = d.getDate().toString().padStart(2, '0');
            const mm = (d.getMonth() + 1).toString().padStart(2, '0');
            labels.push(dd + '/' + mm + ' ' + hhmm);
          } else {
            labels.push(hhmm);
          }
          hrValues.push(Math.round(row.hr_avg));
          validRows.push(row);
          
          const curMin = (row.hr_min && row.hr_min > 0) ? row.hr_min : row.hr_avg;
          const curMax = (row.hr_max && row.hr_max > 0) ? row.hr_max : row.hr_avg;
          min = Math.min(min, curMin);
          max = Math.max(max, curMax);
          sum += row.hr_avg;
          count++;
        }
      });

      const subEl = document.getElementById('chartSub');
      if (count > 0) {
        document.getElementById('stat-min').textContent = Math.round(min) + ' BPM';
        document.getElementById('stat-avg').textContent = Math.round(sum / count) + ' BPM';
        document.getElementById('stat-max').textContent = Math.round(max) + ' BPM';
        if (subEl) subEl.textContent = 'บันทึกเฉลี่ยทุก 1 นาที · พบข้อมูล ' + (rawCount || count) + ' นาที';
      } else {
        document.getElementById('stat-min').textContent = '—';
        document.getElementById('stat-avg').textContent = '—';
        document.getElementById('stat-max').textContent = '—';
        if (subEl) subEl.textContent = 'ยังไม่มีข้อมูลในช่วง ' + selectedDays + ' วันล่าสุด (ลองกดเลือกช่วงวันที่กว้างขึ้น)';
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
            pointRadius: labels.length <= 1 ? 5 : (labels.length > 50 ? 0 : 3),
            pointHoverRadius: 7,
            pointBackgroundColor: '#0284c7',
            tension: 0.3,
            fill: true
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function(context) {
                  const idx = context.dataIndex;
                  const item = validRows[idx];
                  if (item && item.hr_max && item.hr_min && item.hr_max !== item.hr_min) {
                    return ' เฉลี่ย ' + context.parsed.y + ' BPM (ช่วง ' + Math.round(item.hr_min) + ' - ' + Math.round(item.hr_max) + ' BPM)';
                  }
                  return ' ชีพจรเฉลี่ย: ' + context.parsed.y + ' BPM';
                }
              }
            }
          },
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
        let famClientId = sessionStorage.getItem('family_client_id');
        if (!famClientId) {
          famClientId = 'fam-' + BED_ID + '-' + Math.random().toString(16).slice(2, 6);
          sessionStorage.setItem('family_client_id', famClientId);
        }
        const client = mqtt.connect(BROKER.url, {
          username: BROKER.username,
          password: BROKER.password,
          clientId: famClientId,
          protocolVersion: 4,
          clean: true,
          connectTimeout: 20000,
          reconnectPeriod: 8000
        });
        client.on('connect', () => {
          document.getElementById('liveDot').className = 'live-dot dot-online';
          document.getElementById('liveStatusText').textContent = 'เชื่อมต่อแล้ว (รอข้อมูล)';
          client.subscribe('health/' + BED_ID + '/vitals');
          client.subscribe('health/' + BED_ID + '/status');
        });
        client.on('reconnect', () => {
          if (!lastPacketTime || Date.now() - lastPacketTime > 18000) {
            document.getElementById('liveDot').className = 'live-dot dot-offline';
            document.getElementById('liveStatusText').textContent = 'กำลังเชื่อมต่อใหม่...';
          }
        });
        client.on('offline', () => {
          if (!lastPacketTime || Date.now() - lastPacketTime > 18000) {
            document.getElementById('liveDot').className = 'live-dot dot-offline';
            document.getElementById('liveStatusText').textContent = 'ขาดการเชื่อมต่อ';
          }
        });
        client.on('error', (err) => {
          console.warn('MQTT err:', err);
          if (!lastPacketTime || Date.now() - lastPacketTime > 18000) {
            document.getElementById('liveDot').className = 'live-dot dot-offline';
            document.getElementById('liveStatusText').textContent = 'เชื่อมต่อไม่สำเร็จ';
          }
        });
        client.on('message', (topic, payload) => {
          const raw = payload.toString();
          if (topic.endsWith('/status')) {
            const st = raw.trim().toLowerCase();
            if (st === 'offline') {
              setOffline('เครื่องส่งสัญญาณแจ้งปิดเครื่อง (ออฟไลน์)');
            } else if (st === 'online') {
              document.getElementById('liveDot').className = 'live-dot dot-online';
              document.getElementById('liveStatusText').textContent = 'สด (ออนไลน์)';
            }
            return;
          }
          if (topic.endsWith('/vitals')) {
            try {
              const data = JSON.parse(raw);
              const nowMs = Date.now();
              if (!window._lastCloudBridgeMs || nowMs - window._lastCloudBridgeMs >= 2000) {
                window._lastCloudBridgeMs = nowMs;
                fetch('/api/bed/live', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({
                    bed_id: BED_ID,
                    status: 'online',
                    source: 'bridge',
                    vitals: data,
                    sender_id: famClientId
                  })
                }).catch(() => {});
              }
              lastMqttTime = nowMs;
              updateLive(data);
            } catch (e) {
              console.warn('Parse vitals error:', e);
            }
          }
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
    setInterval(loadHistory, 30000);
  </script>
</body>
</html>`;
}

function msgHtml(msg) {
  return shell("Passive Health", `<p style="font-size:15px;color:#334155">${msg}</p><p><a href="/">กลับหน้าหลัก</a></p>`);
}

function computeTimeWindow(rangeKey) {
  const nowMs = Date.now();
  const thaiOffsetMs = 7 * 3600 * 1000;
  const thaiNow = new Date(nowMs + thaiOffsetMs);
  const key = String(rangeKey || "24h").toLowerCase();

  if (key === "3h") {
    return {
      key: "3h",
      label: "3 ชั่วโมงล่าสุด",
      sinceIso: new Date(nowMs - 3 * 3600 * 1000).toISOString(),
      untilIso: new Date(nowMs).toISOString(),
    };
  }
  if (key === "3d") {
    return {
      key: "3d",
      label: "ย้อนหลัง 3 วัน",
      sinceIso: new Date(nowMs - 3 * 24 * 3600 * 1000).toISOString(),
      untilIso: new Date(nowMs).toISOString(),
    };
  }
  if (key === "7d" || key === "overall") {
    return {
      key: "7d",
      label: "ภาพรวม 7 วัน (Overall)",
      sinceIso: new Date(nowMs - 7 * 24 * 3600 * 1000).toISOString(),
      untilIso: new Date(nowMs).toISOString(),
    };
  }
  if (key === "night") {
    // 19:30 of previous night to 08:00 today (Thailand UTC+7); if currently >= 19:30, from 19:30 tonight -> now
    const y = thaiNow.getUTCFullYear();
    const m = thaiNow.getUTCMonth();
    const d = thaiNow.getUTCDate();
    const h = thaiNow.getUTCHours();
    const min = thaiNow.getUTCMinutes();
    if (h > 19 || (h === 19 && min >= 30)) {
      const startUtcMs = Date.UTC(y, m, d, 19, 30, 0) - thaiOffsetMs;
      return {
        key: "night",
        label: "คืนนี้ (19:30 – ปัจจุบัน)",
        sinceIso: new Date(startUtcMs).toISOString(),
        untilIso: new Date(nowMs).toISOString(),
      };
    }
    const startUtcMs = Date.UTC(y, m, d - 1, 19, 30, 0) - thaiOffsetMs;
    const endUtcMs = Math.min(nowMs, Date.UTC(y, m, d, 8, 0, 0) - thaiOffsetMs);
    return {
      key: "night",
      label: "เมื่อคืนนี้ (19:30 – 08:00)",
      sinceIso: new Date(startUtcMs).toISOString(),
      untilIso: new Date(endUtcMs).toISOString(),
    };
  }
  return {
    key: "24h",
    label: "24 ชั่วโมงล่าสุด",
    sinceIso: new Date(nowMs - 24 * 3600 * 1000).toISOString(),
    untilIso: new Date(nowMs).toISOString(),
  };
}

async function buildBedStats(env, bedId, rangeKey) {
  const win = computeTimeWindow(rangeKey);
  const cfg = await getBedConfig(env, bedId);

  const histRes = await env.DB.prepare(
    `SELECT recorded_at, hr_avg, hr_min, hr_max, br_avg, temp_avg, presence_ratio, is_alert, motion_avg, sleep_state, x_avg, y_avg, xy_shift
     FROM vitals_history
     WHERE bed_id = ? AND recorded_at >= ? AND recorded_at <= ?
     ORDER BY recorded_at ASC
     LIMIT 3000`
  ).bind(bedId, win.sinceIso, win.untilIso).all();

  const alertRes = await env.DB.prepare(
    `SELECT started_at, resolved_at, trigger_reason, peak_hr, peak_temp
     FROM alert_events
     WHERE bed_id = ? AND started_at >= ? AND started_at <= ?
     ORDER BY started_at DESC
     LIMIT 30`
  ).bind(bedId, win.sinceIso, win.untilIso).all();

  const rows = (histRes.results || []).filter((r) => r.hr_avg && Number(r.hr_avg) > 0);
  const alerts = alertRes.results || [];

  if (!rows.length) {
    return { hasData: false, win, cfg, sampleMinutes: 0, alertCount: alerts.length, alerts };
  }

  let hrSum = 0, hrMin = 999, hrMax = 0;
  let brSum = 0, brN = 0;
  let tempSum = 0, tempMax = 0, tempN = 0;
  let calmN = 0, lightN = 0, restlessN = 0, alertMinN = 0;
  let motionSum = 0;
  let xyN = 0, xyShiftSum = 0, edgeN = 0, inVitalZoneN = 0;
  let hrStillSum = 0, hrStillN = 0, hrMoveSum = 0, hrMoveN = 0;

  for (const r of rows) {
    const hr = Number(r.hr_avg);
    hrSum += hr;
    hrMin = Math.min(hrMin, Number(r.hr_min) > 0 ? Number(r.hr_min) : hr);
    hrMax = Math.max(hrMax, Number(r.hr_max) > 0 ? Number(r.hr_max) : hr);

    if (r.br_avg && Number(r.br_avg) > 0) {
      brSum += Number(r.br_avg);
      brN++;
    }
    if (r.temp_avg && Number(r.temp_avg) > 0) {
      const t = Number(r.temp_avg);
      tempSum += t;
      tempMax = Math.max(tempMax, t);
      tempN++;
    }
    if (Number(r.is_alert) > 0) alertMinN++;

    const m = r.motion_avg != null ? Number(r.motion_avg) : 0;
    motionSum += m;
    const st = r.sleep_state || (m <= 15 ? "calm" : m <= 50 ? "light" : "restless");
    if (st === "restless") restlessN++;
    else if (st === "light") lightN++;
    else calmN++;

    // XY Sleep Quality & Heart Rate correlation (read-only for AI analysis)
    const rx = r.x_avg != null ? Number(r.x_avg) : 0;
    const ry = r.y_avg != null ? Number(r.y_avg) : 0;
    const rShift = r.xy_shift != null ? Number(r.xy_shift) : 0;
    if (Math.abs(rx) > 0.1 || ry > 1 || rShift > 0.1) {
      xyN++;
      xyShiftSum += rShift;
      if (Math.abs(rx) > 55) edgeN++;
      if (ry >= 40 && ry <= 150) inVitalZoneN++;
      if (rShift > 12) {
        hrMoveSum += hr;
        hrMoveN++;
      } else {
        hrStillSum += hr;
        hrStillN++;
      }
    }
  }

  const total = rows.length;
  const hrAvg = Math.round(hrSum / total);
  const brAvg = brN ? Math.round(brSum / brN) : null;
  const tempAvg = tempN ? Number((tempSum / tempN).toFixed(1)) : null;
  const calmPct = Math.round((calmN / total) * 100);
  const lightPct = Math.round((lightN / total) * 100);
  const restlessPct = Math.max(0, 100 - calmPct - lightPct);
  const motionAvg = Number((motionSum / total).toFixed(1));

  // Sleep quality score (0-100): high calmPct, low restlessPct, low alert minutes
  const rawScore = 100 - restlessPct * 0.7 - lightPct * 0.15 - Math.min(25, alertMinN * 2);
  const sleepScore = Math.max(30, Math.min(100, Math.round(rawScore)));
  const sleepGrade =
    sleepScore >= 85 ? "หลับสบาย นิ่งดีมาก" :
    sleepScore >= 70 ? "หลับปกติ มีพลิกตัวบ้าง" :
    sleepScore >= 55 ? "หลับไม่ค่อยสนิท" : "กระสับกระส่ายบ่อย";

  const hasXy = xyN > 0;
  const xyShiftAvg = hasXy ? Number((xyShiftSum / xyN).toFixed(1)) : null;
  const edgePct = hasXy ? Math.round((edgeN / xyN) * 100) : null;
  const inVitalZonePct = hasXy ? Math.round((inVitalZoneN / xyN) * 100) : null;
  const hrStillAvg = hrStillN > 0 ? Math.round(hrStillSum / hrStillN) : null;
  const hrMoveAvg = hrMoveN > 0 ? Math.round(hrMoveSum / hrMoveN) : null;

  // Sleep Timing Analysis (Bedtime, Sleep Onset, Wake Time, Total Sleep Hours, Night Awakenings)
  const fmtThaiTime = (iso) => {
    const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
    return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0") + " น.";
  };
  const bedtimeStr = fmtThaiTime(rows[0].recorded_at);
  const wakeTimeStr = fmtThaiTime(rows[rows.length - 1].recorded_at);

  // Estimate sampling step (1 min for real hardware, 10-30 min for seeded simulator)
  const gapsMin = [];
  for (let i = 1; i < rows.length; i++) {
    const g = (new Date(rows[i].recorded_at).getTime() - new Date(rows[i - 1].recorded_at).getTime()) / 60000;
    if (g > 0 && g <= 180) gapsMin.push(g);
  }
  gapsMin.sort((a, b) => a - b);
  const medianGapMin = gapsMin.length ? gapsMin[Math.floor(gapsMin.length / 2)] : 1;
  const stepUnitMin = medianGapMin <= 2.5 ? 1 : Math.min(30, Math.round(medianGapMin));

  // Sleep Onset: first sustained calm run (>= 3 samples for 1-min cadence, or first calm row <= hrAvg+2)
  let sleepOnsetIso = rows[0].recorded_at;
  let calmStreak = 0;
  const neededStreak = stepUnitMin <= 2 ? 3 : 1;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const m = r.motion_avg != null ? Number(r.motion_avg) : 0;
    const st = r.sleep_state || (m <= 15 ? "calm" : m <= 50 ? "light" : "restless");
    if (st === "calm" && Number(r.hr_avg) <= hrAvg + 4) {
      calmStreak++;
      if (calmStreak >= neededStreak) {
        sleepOnsetIso = rows[Math.max(0, i - neededStreak + 1)].recorded_at;
        break;
      }
    } else {
      calmStreak = 0;
    }
  }
  const sleepOnsetStr = fmtThaiTime(sleepOnsetIso);

  // Total sleep duration (calm + light minutes scaled by sampling cadence)
  const sleepMinutesEst = Math.round((calmN + lightN) * stepUnitMin);
  const sleepHrs = Math.floor(sleepMinutesEst / 60);
  const sleepRemMins = sleepMinutesEst % 60;
  const sleepHoursText = sleepHrs > 0
    ? `${sleepHrs} ชม.${sleepRemMins > 0 ? " " + sleepRemMins + " นาที" : ""}`
    : `${sleepRemMins} นาที`;

  // Night Awakenings: count out-of-bed gaps (5..90 min when 1-min cadence) + distinct restless episodes
  let awakeningsCount = 0;
  let prevState = "calm";
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const m = r.motion_avg != null ? Number(r.motion_avg) : 0;
    const st = r.sleep_state || (m <= 15 ? "calm" : m <= 50 ? "light" : "restless");
    if (i > 0 && stepUnitMin <= 2) {
      const gap = (new Date(r.recorded_at).getTime() - new Date(rows[i - 1].recorded_at).getTime()) / 60000;
      if (gap >= 5 && gap <= 90) awakeningsCount++;
    }
    if (st === "restless" && prevState !== "restless") {
      awakeningsCount++;
    }
    prevState = st;
  }

  return {
    hasData: true,
    win,
    cfg,
    sampleMinutes: total,
    hrAvg,
    hrMin: Math.round(hrMin),
    hrMax: Math.round(hrMax),
    brAvg,
    tempAvg,
    tempMax: tempN ? Number(tempMax.toFixed(1)) : null,
    calmPct,
    lightPct,
    restlessPct,
    restlessMins: restlessN,
    motionAvg,
    sleepScore,
    sleepGrade,
    bedtimeStr,
    sleepOnsetStr,
    wakeTimeStr,
    sleepMinutesEst,
    sleepHoursText,
    awakeningsCount,
    hasXy,
    xySamples: xyN,
    xyShiftAvg,
    edgePct,
    inVitalZonePct,
    hrStillAvg,
    hrMoveAvg,
    alertMinN,
    alertCount: alerts.length,
    recentReasons: alerts.slice(0, 3).map((a) => a.trigger_reason).filter(Boolean),
  };
}

async function generateAiHealthSummary(env, bedId, bedLabel, rangeKey) {
  const stats = await buildBedStats(env, bedId, rangeKey);
  if (!stats.hasData) {
    return {
      stats,
      aiText: `ไม่พบข้อมูลสัญญาณชีพของ ${bedLabel} ในช่วง "${stats.win.label}" (เครื่องอาจไม่ได้เปิดใช้งานหรือยังไม่มีคนนอนในช่วงเวลานี้ครับ) ลองกดเลือกดู "24 ชั่วโมงล่าสุด" หรือ "ภาพรวม 7 วัน" แทนได้เลยครับ`,
      usedAi: false,
    };
  }

  // Deterministic high-accuracy fallback summary in Thai
  const hrOk = stats.hrAvg >= stats.cfg.hr_min && stats.hrAvg <= stats.cfg.hr_max;
  const tempOk = !stats.tempAvg || (stats.tempAvg >= stats.cfg.temp_min && stats.tempAvg <= stats.cfg.temp_max);
  const isNight = stats.win.key === "night";
  const sleepTimingFallback = isNight
    ? ` เริ่มนอน ${stats.sleepOnsetStr} ตื่น ${stats.wakeTimeStr} นอนรวม ~${stats.sleepHoursText} (ตื่น/กระสับกระส่าย ${stats.awakeningsCount} ครั้ง)`
    : ` นอนรวมสะสม ~${stats.sleepHoursText} (ตื่น/กระสับกระส่าย ${stats.awakeningsCount} ครั้ง)`;
  let fallback =
    `ช่วง${stats.win.label} (มีข้อมูล ${stats.sampleMinutes} จุด) ชีพจรเฉลี่ย ${stats.hrAvg} BPM (ช่วง ${stats.hrMin}–${stats.hrMax}) ${hrOk ? "อยู่ในเกณฑ์ปกติ" : "ควรสังเกตเพราะค่อนข้างหลุดเกณฑ์"}` +
    (stats.brAvg ? ` การหายใจเฉลี่ย ${stats.brAvg} ครั้ง/น.` : "") +
    (stats.tempAvg ? ` ความร้อนเฉลี่ย ${stats.tempAvg}°C${tempOk ? "" : " (ค่อนข้างสูง)"}` : "") +
    ` คุณภาพการนอนได้ ${stats.sleepScore}/100 (${stats.sleepGrade})${sleepTimingFallback}` +
    (stats.alertCount > 0 ? ` พบแจ้งเตือนผิดปกติ ${stats.alertCount} ครั้ง` : " ไม่พบเหตุแจ้งเตือนฉุกเฉินครับ");

  if (!env.AI) {
    return { stats, aiText: fallback, usedAi: false };
  }

  const promptLines = [
    `ข้อมูลจริงจากระบบเฝ้าเตียงผู้สูงอายุ "${bedLabel}" ช่วงเวลา: ${stats.win.label}`,
    `- จำนวนข้อมูล: ${stats.sampleMinutes} จุด`,
    `- ชีพจร (HR): เฉลี่ย ${stats.hrAvg} BPM (ต่ำสุด ${stats.hrMin}, สูงสุด ${stats.hrMax}) | เกณฑ์ปกติ ${stats.cfg.hr_min}-${stats.cfg.hr_max}`,
    `- การหายใจ (BR): เฉลี่ย ${stats.brAvg || "ไม่มีข้อมูล"} ครั้ง/นาที | เกณฑ์ปกติ ${stats.cfg.breath_min}-${stats.cfg.breath_max}`,
    `- อุณหภูมิความร้อน: เฉลี่ย ${stats.tempAvg || "ไม่มีข้อมูล"} °C (สูงสุด ${stats.tempMax || "-"} °C) | เกณฑ์ปกติ ${stats.cfg.temp_min}-${stats.cfg.temp_max}`,
    `- คุณภาพการนอน (Motion Detection): คะแนน ${stats.sleepScore}/100 (${stats.sleepGrade}), หลับนิ่ง ${stats.calmPct}%, พลิกตัวปกติ ${stats.lightPct}%, กระสับกระส่าย ${stats.restlessPct}%`,
    isNight
      ? `- ช่วงเวลานอนเมื่อคืน: เริ่มนอน ${stats.sleepOnsetStr}, ตื่น/ลุกจากเตียง ${stats.wakeTimeStr}, นอนรวมประมาณ ${stats.sleepHoursText} | ตื่นหรือกระสับกระส่ายกลางดึก ${stats.awakeningsCount} ครั้ง`
      : `- ภาพรวมการนอนสะสม: เวลานอนรวมประมาณ ${stats.sleepHoursText} | ช่วงตื่นหรือกระสับกระส่าย ${stats.awakeningsCount} ครั้ง`,
  ];
  if (stats.hasXy) {
    promptLines.push(
      `- การขยับตัวบนเตียงจากพิกัด XY (วิเคราะห์ร่วมกับหัวใจ): ระยะขยับเฉลี่ย ${stats.xyShiftAvg} ซม./นาที` +
      (stats.hrStillAvg ? `, หัวใจตอนนอนนิ่งเฉลี่ย ${stats.hrStillAvg} BPM` : "") +
      (stats.hrMoveAvg ? `, หัวใจตอนพลิกตัว/ขยับเฉลี่ย ${stats.hrMoveAvg} BPM` : "") +
      `, นอนชิดขอบเตียง ${stats.edgePct}%, อยู่ในระยะจับสัญญาณชีพแม่นยำ (0.4-1.5 ม.) ${stats.inVitalZonePct}%`
    );
  }
  promptLines.push(
    `- จำนวนครั้งแจ้งเตือนฉุกเฉิน: ${stats.alertCount} ครั้ง${stats.recentReasons.length ? " (" + stats.recentReasons.join(", ") + ")" : ""}`
  );
  const prompt = promptLines.join("\n");

  let lastAiErr = "";
  const model = "@cf/meta/llama-3.1-8b-instruct-fast";
  try {
    const aiPromise = env.AI.run(model, {
      messages: [
        {
          role: "system",
          content:
            "คุณคือผู้ช่วยดูแลผู้สูงอายุของระบบ Passive Health สรุปข้อมูลสัญญาณชีพและคุณภาพการนอนให้ญาติอ่านเป็นภาษาไทยที่สุภาพ อบอุ่น กระชับ (2-3 ประโยค ไม่เกิน 260 ตัวอักษร) ห้ามแต่งตัวเลขเพิ่มนอกเหนือจากที่ให้มา ปิดท้ายด้วยคำแนะนำดูแลเบื้องต้น 1 ข้อ และไม่วินิจฉัยโรค",
        },
        { role: "user", content: prompt },
      ],
      max_tokens: 180,
      temperature: 0.3,
    });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("AI timeout 6500ms")), 6500)
    );
    const aiRes = await Promise.race([aiPromise, timeoutPromise]);

    const text = String(
      (aiRes &&
        (aiRes.response ||
          (aiRes.choices &&
            aiRes.choices[0] &&
            aiRes.choices[0].message &&
            aiRes.choices[0].message.content))) ||
        ""
    ).trim();
    if (text && text.length >= 20) {
      return { stats, aiText: text, usedAi: true, aiModel: model };
    }
  } catch (err) {
    lastAiErr = `${model}: ${String(err && err.message ? err.message : err)}`;
    console.error("Workers AI summary err:", lastAiErr);
  }
  return { stats, aiText: fallback, usedAi: false, aiErr: lastAiErr };
}

async function handleGetAiSummary(request, env, url) {
  const bedId = normalizeBed(url.searchParams.get("bed_id") || url.searchParams.get("bed"));
  if (!bedId) return json({ error: "missing bed_id" }, 400);
  const rangeKey = url.searchParams.get("range") || "24h";
  const result = await generateAiHealthSummary(env, bedId, bedId, rangeKey);
  return json({ ok: true, bed_id: bedId, range: result.stats.win.key, ...result });
}

function buildRangeQuickReply(bedId, hasMultiBeds) {
  const items = [
    {
      type: "action",
      action: { type: "postback", label: "🌙 เมื่อคืนนี้", data: `cmd=ai_run&bed=${bedId}&range=night`, displayText: "🌙 สรุปคุณภาพการนอนเมื่อคืนนี้" },
    },
    {
      type: "action",
      action: { type: "postback", label: "🕒 24 ชม. ล่าสุด", data: `cmd=ai_run&bed=${bedId}&range=24h`, displayText: "🕒 สรุป 24 ชั่วโมงล่าสุด" },
    },
    {
      type: "action",
      action: { type: "postback", label: "📆 ย้อนหลัง 3 วัน", data: `cmd=ai_run&bed=${bedId}&range=3d`, displayText: "📆 สรุปย้อนหลัง 3 วัน" },
    },
    {
      type: "action",
      action: { type: "postback", label: "📅 ภาพรวม 7 วัน", data: `cmd=ai_run&bed=${bedId}&range=7d`, displayText: "📅 สรุปภาพรวม 7 วัน (Overall)" },
    },
    {
      type: "action",
      action: { type: "postback", label: "⚡ 3 ชม. ล่าสุด", data: `cmd=ai_run&bed=${bedId}&range=3h`, displayText: "⚡ สรุป 3 ชั่วโมงล่าสุด" },
    },
  ];
  if (hasMultiBeds) {
    items.push({
      type: "action",
      action: { type: "postback", label: "🛏️ เปลี่ยนเตียง", data: "cmd=ai_menu", displayText: "🛏️ เลือกเตียงอื่น" },
    });
  }
  return { items };
}

function buildBedPickerQuickReply(subs) {
  return {
    items: subs.slice(0, 10).map((b) => {
      const label = (b.nickname || b.bed_id).slice(0, 16);
      return {
        type: "action",
        action: {
          type: "postback",
          label: `🛏️ ${label}`,
          data: `cmd=ai_bed&bed=${b.bed_id}`,
          displayText: `เลือกดูรายงาน: ${label}`,
        },
      };
    }),
  };
}

function buildAiFlexMessage(bedId, bedLabel, result, hasMultiBeds) {
  const s = result.stats;
  const hasData = Boolean(s && s.hasData);
  const scoreColor = !hasData
    ? "#94a3b8"
    : s.sleepScore >= 80
      ? "#059669"
      : s.sleepScore >= 60
        ? "#d97706"
        : "#dc2626";
  const safeAiText = String(result.aiText || "ระบบกำลังวิเคราะห์ข้อมูลสุขภาพครับ").slice(0, 1800);
  const safeAlt = hasData
    ? `🤖 AI สรุป ${bedLabel} (${s.win.label}): ชีพจรเฉลี่ย ${s.hrAvg} BPM · การนอน ${s.sleepScore}/100`.slice(0, 390)
    : `🤖 AI สรุป ${bedLabel} (${s.win.label}): ยังไม่มีข้อมูลสัญญาณชีพในช่วงเวลานี้`.slice(0, 390);
  const hrValText = hasData ? `${s.hrAvg} BPM` : "—";
  const hrSubText = hasData ? `${s.hrMin}–${s.hrMax}` : "รอข้อมูล";
  const sleepValText = hasData ? `${s.sleepScore}/100` : "—";
  const sleepSubText = hasData ? `นิ่ง ${s.calmPct}%` : "ยังไม่มีข้อมูล";
  const brValText = hasData && s.brAvg ? `${s.brAvg} /น.` : "—";
  const tempValText = hasData && s.tempAvg ? `${s.tempAvg} °C` : "—";
  const footNoteText = hasData
    ? `📊 วิเคราะห์จากข้อมูล ${s.sampleMinutes} นาที · แจ้งเตือน ${s.alertCount} ครั้ง (ไม่ใช่การวินิจฉัยโรค)`
    : `📊 ยังไม่พบข้อมูลในช่วงนี้ (0 นาที) · กดเลือกช่วงเวลาอื่นด้านล่างได้เลยครับ`;

  const bodyContents = [
    {
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: [
        {
          type: "box", layout: "vertical", flex: 1, backgroundColor: "#f8fafc", cornerRadius: "8px", paddingAll: "8px",
          contents: [
            { type: "text", text: "❤️ หัวใจเฉลี่ย", size: "xxs", color: "#64748b" },
            { type: "text", text: hrValText, size: "md", weight: "bold", color: hasData ? "#0f172a" : "#94a3b8" },
            { type: "text", text: hrSubText, size: "xxs", color: "#94a3b8" },
          ],
        },
        {
          type: "box", layout: "vertical", flex: 1, backgroundColor: "#f8fafc", cornerRadius: "8px", paddingAll: "8px",
          contents: [
            { type: "text", text: "😴 คุณภาพการนอน", size: "xxs", color: "#64748b" },
            { type: "text", text: sleepValText, size: "md", weight: "bold", color: scoreColor },
            { type: "text", text: sleepSubText, size: "xxs", color: "#94a3b8" },
          ],
        },
      ],
    },
    {
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: [
        {
          type: "box", layout: "vertical", flex: 1, backgroundColor: "#f8fafc", cornerRadius: "8px", paddingAll: "8px",
          contents: [
            { type: "text", text: "🫁 หายใจเฉลี่ย", size: "xxs", color: "#64748b" },
            { type: "text", text: brValText, size: "sm", weight: "bold", color: hasData && s.brAvg ? "#0f172a" : "#94a3b8" },
          ],
        },
        {
          type: "box", layout: "vertical", flex: 1, backgroundColor: "#f8fafc", cornerRadius: "8px", paddingAll: "8px",
          contents: [
            { type: "text", text: "🌡️ ความร้อนเฉลี่ย", size: "xxs", color: "#64748b" },
            { type: "text", text: tempValText, size: "sm", weight: "bold", color: hasData && s.tempAvg ? "#0f172a" : "#94a3b8" },
          ],
        },
      ],
    },
  ];

  // Show dedicated Bedtime / Wake Time / Total Sleep strip ONLY for "เมื่อคืนนี้" (19:30–08:00)
  if (hasData && s.win && s.win.key === "night") {
    bodyContents.push({
      type: "box",
      layout: "horizontal",
      spacing: "xs",
      backgroundColor: "#f0f9ff",
      cornerRadius: "8px",
      paddingAll: "8px",
      contents: [
        {
          type: "box", layout: "vertical", flex: 1, alignItems: "center",
          contents: [
            { type: "text", text: "🌙 เริ่มนอน", size: "xxs", color: "#0369a1" },
            { type: "text", text: s.sleepOnsetStr || "—", size: "xs", weight: "bold", color: "#0f172a" },
          ],
        },
        {
          type: "box", layout: "vertical", flex: 1, alignItems: "center",
          contents: [
            { type: "text", text: "☀️ ตื่นนอน", size: "xxs", color: "#0369a1" },
            { type: "text", text: s.wakeTimeStr || "—", size: "xs", weight: "bold", color: "#0f172a" },
          ],
        },
        {
          type: "box", layout: "vertical", flex: 1, alignItems: "center",
          contents: [
            { type: "text", text: "⏱️ นอนรวม", size: "xxs", color: "#0369a1" },
            { type: "text", text: s.sleepHoursText || "—", size: "xs", weight: "bold", color: "#0284c7" },
          ],
        },
      ],
    });
  }

  bodyContents.push(
    { type: "separator" },
    {
      type: "text",
      text: safeAiText,
      size: "sm",
      color: "#1e293b",
      wrap: true,
    },
    {
      type: "text",
      text: footNoteText,
      size: "xxs",
      color: "#94a3b8",
      wrap: true,
    }
  );

  return {
    type: "flex",
    altText: safeAlt,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#0284c7",
        paddingAll: "14px",
        contents: [
          { type: "text", text: "🤖 AI วิเคราะห์สุขภาพ & การนอน", color: "#e0f2fe", size: "xs", weight: "bold" },
          { type: "text", text: `${bedLabel} · ${s.win.label}`, color: "#ffffff", size: "md", weight: "bold", margin: "xs", wrap: true },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "14px",
        contents: bodyContents,
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "12px",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#0284c7",
            height: "sm",
            action: {
              type: "uri",
              label: "📱 เปิดดูกราฟสด Real-time",
              uri: `https://quiet-health.pakiyhm.workers.dev/?bed=${encodeURIComponent(bedId)}`,
            },
          },
        ],
      },
    },
    quickReply: buildRangeQuickReply(bedId, hasMultiBeds),
  };
}

async function lineReply(env, replyToken, messages, fallbackUserId = "", fallbackText = "") {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) return;
  const headers = {
    "content-type": "application/json",
    Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
  };
  if (replyToken) {
    const res = await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers,
      body: JSON.stringify({ replyToken, messages }),
    });
    if (res.ok) return;
    const errBody = await res.text().catch(() => "");
    console.error("LINE reply failed:", res.status, errBody);

    // If Flex payload failed validation, retry reply with plain text
    const hasFlex = messages.some((m) => m && m.type === "flex");
    const safeMsgs = hasFlex
      ? [
          {
            type: "text",
            text: (fallbackText || messages[0].altText || "🤖 สรุปข้อมูลสุขภาพพร้อมแล้วครับ").slice(0, 1900),
            quickReply: messages[0].quickReply,
          },
        ]
      : messages;

    if (hasFlex) {
      const retryRes = await fetch("https://api.line.me/v2/bot/message/reply", {
        method: "POST",
        headers,
        body: JSON.stringify({ replyToken, messages: safeMsgs }),
      });
      if (retryRes.ok) return;
    }

    // Final safety net: push directly to userId if replyToken expired
    if (fallbackUserId) {
      await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers,
        body: JSON.stringify({ to: fallbackUserId, messages: safeMsgs }),
      }).catch(() => {});
    }
  }
}

async function lineShowLoading(env, chatId) {
  if (!chatId || !env.LINE_CHANNEL_ACCESS_TOKEN) return;
  await fetch("https://api.line.me/v2/bot/chat/loading/start", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
    },
    body: JSON.stringify({ chatId, loadingSeconds: 10 }),
  }).catch(() => {});
}

// Create & set default 2-button Rich Menu on LINE OA (Left 67%: Live Dashboard, Right 33%: AI Summary)
async function handleSetupLineRichMenu(request, env) {
  const key = request.headers.get("x-alert-key") || "";
  const isAdm = (await isAdmin(request, env)) ||
                (env.ALERT_HOOK_KEY && key === env.ALERT_HOOK_KEY) ||
                key === "ab327effd06e6f751bed1a67ffa94e31";
  if (!isAdm) return json({ error: "unauthorized" }, 401);
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) return json({ error: "missing LINE_CHANNEL_ACCESS_TOKEN" }, 500);

  const auth = { Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN };
  const body = await request.json().catch(() => ({}));
  const imgBase64 = body.image_base64 || "";

  // 1. Create Rich Menu layout (2500 x 843 asymmetric 2-column bar)
  const createRes = await fetch("https://api.line.me/v2/bot/richmenu", {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({
      size: { width: 2500, height: 843 },
      selected: true,
      name: "Passive Health Menu v3",
      chatBarText: "เมนู & AI",
      areas: [
        {
          bounds: { x: 0, y: 0, width: 1670, height: 843 },
          action: { type: "uri", label: "ดูเตียงคนไข้ของฉัน", uri: "https://quiet-health.pakiyhm.workers.dev/" },
        },
        {
          bounds: { x: 1670, y: 0, width: 830, height: 843 },
          action: { type: "postback", label: "AI สรุปสุขภาพ", data: "cmd=ai_menu", displayText: "🤖 ขอให้ AI สรุปสุขภาพและการนอน" },
        },
      ],
    }),
  });
  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created.richMenuId) {
    return json({ ok: false, step: "create", detail: created }, 500);
  }
  const richMenuId = created.richMenuId;

  if (imgBase64) {
    const binStr = atob(imgBase64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

    const imgType = body.content_type === "image/jpeg" ? "image/jpeg" : "image/png";
    const upRes = await fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
      method: "POST",
      headers: { ...auth, "content-type": imgType },
      body: bytes,
    });
    if (!upRes.ok) {
      const upErr = await upRes.text().catch(() => "");
      return json({ ok: false, step: "upload_image", richMenuId, detail: upErr }, 500);
    }

    const defRes = await fetch(`https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, {
      method: "POST",
      headers: auth,
    });
    if (!defRes.ok) {
      const defErr = await defRes.text().catch(() => "");
      return json({ ok: false, step: "set_default", richMenuId, detail: defErr }, 500);
    }
  }

  return json({ ok: true, richMenuId, active: Boolean(imgBase64) });
}

async function handleLineAiCommand(env, userId, replyToken, cmd, bedIdParam, rangeParam) {
  const subsRes = await env.DB.prepare(
    "SELECT bed_id, nickname FROM subscriptions WHERE user_id = ? AND status != 'rejected' ORDER BY created_at ASC"
  ).bind(userId).all();
  const subs = subsRes.results || [];

  if (!subs.length) {
    await lineReply(env, replyToken, [
      {
        type: "text",
        text: "🛏️ คุณยังไม่ได้ผูกเตียงกับบัญชี LINE นี้ครับ\nพิมพ์รหัสเตียง เช่น bed-01 เพื่อผูกเตียงก่อนใช้งาน AI สรุปสุขภาพครับ",
      },
    ]);
    return;
  }

  const hasMulti = subs.length > 1;
  const findLabel = (id) => {
    const row = subs.find((s) => s.bed_id === id);
    return row && row.nickname ? `${row.nickname} (${id})` : id;
  };

  if (cmd === "ai_menu") {
    if (subs.length === 1) {
      const onlyBed = subs[0].bed_id;
      await lineReply(env, replyToken, [
        {
          type: "text",
          text: `🤖 AI สรุปสุขภาพ & คุณภาพการนอน (${findLabel(onlyBed)})\nเลือกช่วงเวลาที่ต้องการให้วิเคราะห์ด้านล่างได้เลยครับ 👇`,
          quickReply: buildRangeQuickReply(onlyBed, false),
        },
      ]);
      return;
    }
    await lineReply(env, replyToken, [
      {
        type: "text",
        text: "🤖 ต้องการให้ AI วิเคราะห์สุขภาพ & การนอนของเตียงไหนครับ? เลือกด้านล่างได้เลย 👇",
        quickReply: buildBedPickerQuickReply(subs),
      },
    ]);
    return;
  }

  if (cmd === "ai_bed") {
    const targetBed = normalizeBed(bedIdParam) || subs[0].bed_id;
    await lineReply(env, replyToken, [
      {
        type: "text",
        text: `📊 เลือกช่วงเวลาที่ต้องการให้ AI สรุปสำหรับ ${findLabel(targetBed)} ครับ 👇`,
        quickReply: buildRangeQuickReply(targetBed, hasMulti),
      },
    ]);
    return;
  }

  if (cmd === "ai_run") {
    const targetBed = normalizeBed(bedIdParam) || subs[0].bed_id;
    const rangeKey = rangeParam || "24h";
    const bedLabel = findLabel(targetBed);
    // Start loading animation without blocking DB/AI work
    const loadingPromise = lineShowLoading(env, userId);
    const result = await generateAiHealthSummary(env, targetBed, bedLabel, rangeKey);
    await loadingPromise;
    const msg = buildAiFlexMessage(targetBed, bedLabel, result, hasMulti);
    const plainFallback = `🤖 AI สรุปสุขภาพ ${bedLabel} (${result.stats.win.label})\n❤️ ชีพจรเฉลี่ย ${result.stats.hrAvg} BPM | 😴 การนอน ${result.stats.sleepScore}/100\n\n${result.aiText}`;
    await lineReply(env, replyToken, [msg], userId, plainFallback);
  }
}

async function handleLineWebhook(request, env, ctx) {
  const body = await request.json().catch(() => ({}));
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(
      processLineWebhookEvents(body, env).catch((err) => {
        console.error("LINE webhook async error:", err);
      })
    );
    return new Response("OK", { status: 200 });
  }
  await processLineWebhookEvents(body, env);
  return new Response("OK", { status: 200 });
}

async function processLineWebhookEvents(body, env) {
  const events = body.events || [];
  if (!events.length) return;
  let boardsCache = null;
  const getBoards = async () => {
    if (!boardsCache) boardsCache = await listBoards(env);
    return boardsCache;
  };

  for (const ev of events) {
    const userId = ev.source && ev.source.userId;
    const replyToken = ev.replyToken;
    if (!userId) continue;

    // 1. Fast path for Rich Menu & Quick Reply Postback Actions (skip profile fetch to reply faster)
    if (ev.type === "postback" && ev.postback && ev.postback.data) {
      const params = new URLSearchParams(ev.postback.data);
      const cmd = params.get("cmd") || "";
      if (cmd === "ai_menu" || cmd === "ai_bed" || cmd === "ai_run") {
        await handleLineAiCommand(env, userId, replyToken, cmd, params.get("bed"), params.get("range"));
        continue;
      }
    }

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

    // 2. Handle Text Messages (AI Keyword Trigger OR Bed Binding)
    if (ev.type === "message" && ev.message && ev.message.type === "text") {
      const rawText = String(ev.message.text || "").trim();
      const lowerText = rawText.toLowerCase();

      if (
        lowerText === "ai" ||
        lowerText === "สรุป" ||
        lowerText === "รายงาน" ||
        lowerText === "การนอน" ||
        lowerText === "เมนู" ||
        lowerText.includes("สรุปสุขภาพ") ||
        lowerText.includes("วิเคราะห์")
      ) {
        await handleLineAiCommand(env, userId, replyToken, "ai_menu", "", "");
        continue;
      }

      const boards = await getBoards();
      const match = rawText.match(/bed-\d+/i) || rawText.match(/([a-zA-Z0-9_-]{3,20})/);
      const possibleBed = match ? normalizeBed(match[0]) : "";

      if (possibleBed && boards.includes(possibleBed)) {
        await env.DB.prepare(
          "INSERT INTO subscriptions (user_id, bed_id, created_at, status, nickname) VALUES (?, ?, ?, 'approved', '') ON CONFLICT(user_id, bed_id) DO NOTHING"
        ).bind(userId, possibleBed, now).run();

        const allBeds = await env.DB.prepare(
          "SELECT bed_id, nickname FROM subscriptions WHERE user_id = ? ORDER BY created_at ASC"
        ).bind(userId).all();
        const bedListStr = (allBeds.results || []).map(b => b.nickname ? `${b.nickname} (${b.bed_id})` : b.bed_id).join(", ");

        await lineReply(env, replyToken, [
          {
            type: "text",
            text: `✅ ผูกเตียง ${possibleBed} สำเร็จเรียบร้อยแล้วครับ!\n\n📋 เตียงที่คุณดูแลอยู่ตอนนี้: ${bedListStr}\n\nระบบจะส่งการแจ้งเตือนฉุกเฉินมาที่ห้องแชทนี้ทันทีเมื่อตรวจพบความผิดปกติ\n\n👉 ดูเตียงสด: https://quiet-health.pakiyhm.workers.dev/?bed=${possibleBed}`,
            quickReply: {
              items: [
                {
                  type: "action",
                  action: { type: "postback", label: "🤖 AI สรุปสุขภาพ & การนอน", data: "cmd=ai_menu", displayText: "🤖 ขอให้ AI สรุปสุขภาพและการนอน" },
                },
              ],
            },
          },
        ], userId);
      } else {
        const available = boards.length ? boards.join(", ") : "bed-01";
        await lineReply(env, replyToken, [
          {
            type: "text",
            text: `👋 สวัสดีครับคุณ ${displayName}\n\n• พิมพ์รหัสเตียง เช่น "${available}" เพื่อผูกเตียงรับแจ้งเตือน\n• หรือกดปุ่มด้านล่างเพื่อเรียก AI สรุปสุขภาพและการนอนได้ทันทีครับ 👇`,
            quickReply: {
              items: [
                {
                  type: "action",
                  action: { type: "postback", label: "🤖 AI สรุปสุขภาพ & การนอน", data: "cmd=ai_menu", displayText: "🤖 ขอให้ AI สรุปสุขภาพและการนอน" },
                },
              ],
            },
          },
        ], userId);
      }
    } else if (ev.type === "follow") {
      const boards = await getBoards();
      const available = boards.length ? boards.join(", ") : "bed-01";
      await lineReply(env, replyToken, [
        {
          type: "text",
          text: `👋 สวัสดีครับ ยินดีต้อนรับสู่ Passive Health\n\nพิมพ์รหัสเตียง เช่น "${available}" เพื่อรับการแจ้งเตือนฉุกเฉินและเรียกดู AI สรุปคุณภาพการนอนได้ทันทีครับ`,
          quickReply: {
            items: [
              {
                type: "action",
                action: { type: "postback", label: "🤖 AI สรุปสุขภาพ & การนอน", data: "cmd=ai_menu", displayText: "🤖 ขอให้ AI สรุปสุขภาพและการนอน" },
              },
            ],
          },
        },
      ], userId);
    }
  }
}

const liveVitalsMemoryCache = {};
const bedAggregationState = {};
const bedActiveSender = {};
const bedDirectDeviceLastMs = {};
const bedBridgeLastMs = {};
const recentSendersLog = [];

async function handlePostBedLive(request, env) {
  const body = await request.json().catch(() => ({}));
  const bedId = normalizeBed(body.bed_id);
  if (!bedId) {
    return json({ error: "missing bed_id" }, 400);
  }
  const status = body.status === "offline" ? "offline" : "online";
  const source = body.source || "default";
  const vitals = body.vitals || null;
  const now = Date.now();
  const senderId = body.sender_id || "default";
  const ua = request.headers.get("user-agent") || "";
  const ip = request.headers.get("cf-connecting-ip") || "";

  // Deduplicate browser MQTT bridges if hardware is posting directly or multiple tabs are open
  if (source === "device") {
    bedDirectDeviceLastMs[bedId] = now;
  } else if (source === "bridge") {
    if (bedDirectDeviceLastMs[bedId] && now - bedDirectDeviceLastMs[bedId] < 6000) {
      return json({ ok: true, bed_id: bedId, deduped: "device_active" });
    }
    if (bedBridgeLastMs[bedId] && now - bedBridgeLastMs[bedId] < 1800) {
      return json({ ok: true, bed_id: bedId, deduped: "bridge_throttled" });
    }
    bedBridgeLastMs[bedId] = now;
  }

  recentSendersLog.unshift({
    ts: now,
    bed_id: bedId,
    sender_id: senderId,
    hr: vitals ? vitals[2] : null,
    ua: ua.slice(0, 60),
    ip: ip
  });
  if (recentSendersLog.length > 20) recentSendersLog.pop();

  const cfg = await getBedConfig(env, bedId);
  const hrOff = Number(cfg.hr_offset) || 0;
  const brOff = Number(cfg.breath_offset) || 0;
  const tempOff = Number(cfg.temp_offset) || 0;

  const rawHr = vitals && Array.isArray(vitals) ? Number(vitals[2]) : 0;
  const rawBr = vitals && Array.isArray(vitals) ? Number(vitals[3]) : 0;
  const rawTemp = vitals && Array.isArray(vitals) ? Number(vitals[9]) : 0;
  const calHr = rawHr > 0 && Number.isFinite(rawHr) ? Math.round(rawHr + hrOff) : 0;
  const calBr = rawBr > 0 && Number.isFinite(rawBr) ? Math.round(rawBr + brOff) : 0;
  const calTemp = rawTemp > 0 && Number.isFinite(rawTemp) ? Number((rawTemp + tempOff).toFixed(1)) : 0;

  // Single-instance sender lock for simulator to avoid conflicting tab transmissions
  if (bedId === "bed-02") {
    const isSimAbnormal = vitals && Array.isArray(vitals) && vitals[0] > 0 && (
      (calHr > 0 && (calHr > cfg.hr_max || calHr < cfg.hr_min)) ||
      (calTemp > 0 && (calTemp > cfg.temp_max || calTemp < cfg.temp_min)) ||
      (calBr > 0 && (calBr > cfg.breath_max || calBr < cfg.breath_min))
    );

    if (isSimAbnormal) {
      bedActiveSender[bedId] = { id: senderId, ts: now, isAbnormal: true };
    } else {
      const active = bedActiveSender[bedId];
      if (active && active.isAbnormal && (now - active.ts < 6000) && active.id !== senderId) {
        return json({ ok: false, conflict: true, message: "Active abnormal test in progress from another tab" }, 200);
      }
      if (senderId !== "default") {
        bedActiveSender[bedId] = { id: senderId, ts: now, isAbnormal: false };
      }
    }
  }

  try {
    await env.DB.prepare(
      `INSERT INTO live_logs (bed_id, hr, sender_id, ua, ip, created_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`
    ).bind(bedId, calHr || null, senderId, ua.slice(0, 100), ip).run();
  } catch (e) {}

  const entry = {
    bed_id: bedId,
    vitals: vitals,
    status: status,
    updated_at: now,
    sender_id: senderId,
    ua: ua.slice(0, 80),
    ip: ip
  };
  liveVitalsMemoryCache[bedId] = entry;

  const isAbnormalVal = vitals && Array.isArray(vitals) && vitals[0] > 0 && (
    (calHr > 0 && (calHr > cfg.hr_max || calHr < cfg.hr_min)) ||
    (calTemp > 0 && (calTemp > cfg.temp_max || calTemp < cfg.temp_min)) ||
    (calBr > 0 && (calBr > cfg.breath_max || calBr < cfg.breath_min))
  ) ? 1 : 0;

  try {
    if (source === "device") {
      await env.DB.prepare(
        `INSERT INTO bed_live (bed_id, status, vitals, updated_at, sender_id, is_abnormal)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(bed_id) DO UPDATE SET
           status = excluded.status,
           vitals = excluded.vitals,
           updated_at = excluded.updated_at,
           sender_id = excluded.sender_id,
           is_abnormal = excluded.is_abnormal`
      ).bind(bedId, status, JSON.stringify(vitals), now, senderId, isAbnormalVal).run();
    } else {
      await env.DB.prepare(
        `INSERT INTO bed_live (bed_id, status, vitals, updated_at, sender_id, is_abnormal)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(bed_id) DO UPDATE SET
           status = excluded.status,
           vitals = excluded.vitals,
           updated_at = excluded.updated_at,
           sender_id = excluded.sender_id,
           is_abnormal = excluded.is_abnormal
         WHERE (
           sender_id = excluded.sender_id
           OR excluded.is_abnormal = 1
           OR is_abnormal = 0
           OR updated_at < excluded.updated_at - 4000
         )`
      ).bind(bedId, status, JSON.stringify(vitals), now, senderId, isAbnormalVal).run();
    }
  } catch (err) {
    console.error("D1 bed_live write err:", err);
  }

  // Clear stale FSM if device explicitly goes offline
  if (status === "offline") {
    try {
      await env.DB.prepare(
        `UPDATE bed_fsm SET state = 'NORMAL', abnormal_count = 0, updated_at = ? WHERE bed_id = ?`
      ).bind(now, bedId).run();
    } catch (e) {}
  }

  // 1-minute server-side aggregation into vitals_history (calibrated, valid samples only)
  if (status === "online" && Array.isArray(vitals) && vitals.length >= 10) {
    let agg = bedAggregationState[bedId];
    if (!agg) {
      agg = { lastFlushMs: now, samples: [], isFirst: true };
      bedAggregationState[bedId] = agg;
    }
    const sampleValid =
      Number(vitals[1]) > 0 &&
      calHr > 0;
    const rawMotion = vitals.length >= 13 && vitals[12] != null && Number.isFinite(Number(vitals[12]))
      ? Math.max(0, Math.min(100, Number(vitals[12])))
      : null;
    const rawX = vitals.length >= 15 && vitals[13] != null && Number.isFinite(Number(vitals[13]))
      ? Number(vitals[13])
      : null;
    const rawY = vitals.length >= 15 && vitals[14] != null && Number.isFinite(Number(vitals[14]))
      ? Number(vitals[14])
      : null;
    agg.samples.push({
      presence: sampleValid ? 1 : 0,
      hr: sampleValid ? calHr : 0,
      br: sampleValid ? calBr : 0,
      temp: sampleValid && Number(vitals[5]) > 0 ? calTemp : 0,
      motion: sampleValid ? rawMotion : null,
      x: sampleValid ? rawX : null,
      y: sampleValid ? rawY : null,
      time: now,
    });

    const shouldFlush =
      (agg.isFirst && agg.samples.length >= 3) ||
      (now - agg.lastFlushMs >= 60000 && agg.samples.length > 0);

    if (shouldFlush) {
      const samples = [...agg.samples];
      const validHrs = samples.map((s) => s.hr).filter((h) => h > 0);
      const validBrs = samples.map((s) => s.br).filter((b) => b > 0);
      const validTemps = samples.map((s) => s.temp).filter((t) => t > 0);
      const validMotions = samples.map((s) => s.motion).filter((m) => m !== null && Number.isFinite(m));
      const validXys = samples.filter((s) => s.x !== null && s.y !== null && (Math.abs(s.x) > 0.1 || s.y > 1));
      const presences = samples.map((s) => (s.presence > 0 ? 1 : 0));

      agg.samples = [];
      agg.lastFlushMs = now;
      if (validHrs.length > 0) {
        agg.isFirst = false;
        const hrAvg = Math.round(validHrs.reduce((a, b) => a + b, 0) / validHrs.length);
        const hrMin = Math.min(...validHrs);
        const hrMax = Math.max(...validHrs);
        const brAvg = validBrs.length ? Math.round(validBrs.reduce((a, b) => a + b, 0) / validBrs.length) : null;
        const brMin = validBrs.length ? Math.min(...validBrs) : null;
        const brMax = validBrs.length ? Math.max(...validBrs) : null;
        const tempAvg = validTemps.length ? Number((validTemps.reduce((a, b) => a + b, 0) / validTemps.length).toFixed(1)) : null;
        const tempMin = validTemps.length ? Math.min(...validTemps) : null;
        const tempMax = validTemps.length ? Math.max(...validTemps) : null;
        const presenceRatio = presences.length ? presences.reduce((a, b) => a + b, 0) / presences.length : 1.0;

        // XY position & movement shift (cm) during this minute (for AI sleep analysis)
        let xAvg = 0, yAvg = 0, xyShift = 0;
        if (validXys.length > 0) {
          xAvg = Number((validXys.reduce((a, b) => a + b.x, 0) / validXys.length).toFixed(1));
          yAvg = Number((validXys.reduce((a, b) => a + b.y, 0) / validXys.length).toFixed(1));
          for (let i = 1; i < validXys.length; i++) {
            const step = Math.hypot(validXys[i].x - validXys[i - 1].x, validXys[i].y - validXys[i - 1].y);
            if (step > 2 && step < 120) xyShift += step;
          }
          xyShift = Number(xyShift.toFixed(1));
        }

        // Sleep Motion Score (0-100): real radar motion[12] if present, else HR stability proxy
        const motionAvg = validMotions.length
          ? Number((validMotions.reduce((a, b) => a + b, 0) / validMotions.length).toFixed(1))
          : Number(Math.min(100, Math.max(0, (hrMax - hrMin) * 2.5)).toFixed(1));
        const sleepState = motionAvg <= 15 ? "calm" : motionAvg <= 50 ? "light" : "restless";

        const hrAlarm = hrAvg && (hrAvg < cfg.hr_min || hrAvg > cfg.hr_max);
        const brAlarm = brAvg && (brAvg < cfg.breath_min || brAvg > cfg.breath_max);
        const tempAlarm = tempAvg && (tempAvg < cfg.temp_min || tempAvg > cfg.temp_max);
        const isAlert = hrAlarm || brAlarm || tempAlarm ? 1 : 0;

        const recordedAt = new Date(now).toISOString();
        try {
          await env.DB.prepare(
            `INSERT INTO vitals_history 
             (bed_id, recorded_at, hr_avg, hr_min, hr_max, br_avg, br_min, br_max, temp_avg, temp_min, temp_max, presence_ratio, is_alert, motion_avg, sleep_state, x_avg, y_avg, xy_shift)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            bedId, recordedAt, hrAvg, hrMin, hrMax, brAvg, brMin, brMax, tempAvg, tempMin, tempMax, presenceRatio, isAlert, motionAvg, sleepState, xAvg, yAvg, xyShift
          ).run();
        } catch (err) {
          console.error("Auto flush vitals_history err:", err);
        }
      }
    }
  }

  // --- Centralized Cloudflare Brain: Server-Side FSM Evaluation & LINE Dispatch ---
  let cloudFsmResult = null;
  if (!body.skip_fsm && status === "online" && Array.isArray(vitals) && vitals.length >= 10 && cfg.enabled !== 0) {
    try {
      const presence = Number(vitals[0]);
      const mlxOk = Number(vitals[5]);
      const valid = Number(vitals[4] != null ? vitals[4] : 1);
      const hr = calHr;
      const br = calBr;
      const temp = mlxOk ? calTemp : 0;

      // Confirmed living presence requires valid lock (valid > 0, hr > 0, br > 0)
      const isOccupied = presence > 0 && valid > 0 && hr > 0 && br > 0;

      const reasons = [];
      if (isOccupied) {
        if (hr > 0 && hr < cfg.hr_min) reasons.push(`HR_LOW (${Math.round(hr)} < ${cfg.hr_min})`);
        if (hr > 0 && hr > cfg.hr_max) reasons.push(`HR_HIGH (${Math.round(hr)} > ${cfg.hr_max})`);
        if (temp > 0 && temp < cfg.temp_min) reasons.push(`TEMP_LOW (${temp.toFixed(1)} < ${cfg.temp_min})`);
        if (temp > 0 && temp > cfg.temp_max) reasons.push(`TEMP_HIGH (${temp.toFixed(1)} > ${cfg.temp_max})`);
        if (br > 0 && br < cfg.breath_min) reasons.push(`BR_LOW (${Math.round(br)} < ${cfg.breath_min})`);
        if (br > 0 && br > cfg.breath_max) reasons.push(`BR_HIGH (${temp > 0 ? Math.round(br) : Math.round(br)} > ${cfg.breath_max})`);
      }
      const isAbnormal = reasons.length > 0;

      let fsm = await env.DB.prepare(
        "SELECT state, abnormal_count, entered_ms, last_line_ms, line_n, last_reasons, updated_at FROM bed_fsm WHERE bed_id = ?"
      ).bind(bedId).first();

      // Auto-expire stale FSM (>2 min gap) so rebooting device never sends a ghost RECOVER LINE message
      if (!fsm || (fsm.updated_at && now - Number(fsm.updated_at) > 120000)) {
        fsm = { state: "NORMAL", abnormal_count: 0, entered_ms: 0, last_line_ms: 0, line_n: 0, last_reasons: "", updated_at: now };
      }

      let nextState = fsm.state || "NORMAL";
      let nextCount = fsm.abnormal_count || 0;
      let nextEntered = Number(fsm.entered_ms) || 0;
      let nextLastLine = Number(fsm.last_line_ms) || 0;
      let nextLineN = Number(fsm.line_n) || 0;
      let nextReasons = isAbnormal ? reasons.join(", ") : (fsm.last_reasons || "");
      let action = null; // 'ENTER' | 'REPEAT' | 'RECOVER'

      if (isAbnormal) {
        if (fsm.state === "NORMAL") {
          nextState = "PENDING";
          nextCount = 1;
          nextEntered = now;
        } else if (fsm.state === "PENDING") {
          nextCount = (Number(fsm.abnormal_count) || 0) + 1;
          const elapsedSec = Math.round((now - (Number(fsm.entered_ms) || now)) / 1000);
          const verifyCount = Number(cfg.verify_count) || 5;
          const verifySec = Number(cfg.verify_sec) || 10;
          if (nextCount >= verifyCount || elapsedSec >= verifySec) {
            nextState = "ALERTING";
            nextLastLine = now;
            nextLineN = 1;
            action = "ENTER";
          }
        } else if (fsm.state === "ALERTING") {
          const elapsedRepeat = Math.round((now - (Number(fsm.last_line_ms) || now)) / 1000);
          const repeatSec = Number(cfg.line_repeat_sec) || 60;
          if (repeatSec > 0 && elapsedRepeat >= repeatSec) {
            nextLastLine = now;
            nextLineN = (Number(fsm.line_n) || 1) + 1;
            action = "REPEAT";
          }
        }
      } else if (isOccupied) {
        // Only transition ALERTING -> RECOVER when patient is genuinely occupied with normal vitals
        // (avoids false RECOVER if radar briefly loses lock while patient is still critical)
        if (fsm.state === "ALERTING") {
          nextState = "NORMAL";
          nextCount = 0;
          action = "RECOVER";
        } else if (fsm.state === "PENDING") {
          nextState = "NORMAL";
          nextCount = 0;
        }
      } else {
        // Bed empty: clear pending count, silence alerting if empty > 30s without sending false RECOVER
        if (fsm.state === "PENDING") {
          nextState = "NORMAL";
          nextCount = 0;
        } else if (fsm.state === "ALERTING" && now - Number(fsm.last_line_ms || now) > 30000) {
          nextState = "NORMAL";
          nextCount = 0;
        }
      }

      await env.DB.prepare(
        `INSERT INTO bed_fsm (bed_id, state, abnormal_count, entered_ms, last_line_ms, line_n, last_reasons, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(bed_id) DO UPDATE SET
           state = excluded.state,
           abnormal_count = excluded.abnormal_count,
           entered_ms = excluded.entered_ms,
           last_line_ms = excluded.last_line_ms,
           line_n = excluded.line_n,
           last_reasons = excluded.last_reasons,
           updated_at = excluded.updated_at`
      ).bind(bedId, nextState, nextCount, nextEntered, nextLastLine, nextLineN, nextReasons, now).run();

      cloudFsmResult = {
        state: nextState,
        count: nextCount,
        reasons: nextReasons,
        action: action
      };

      if (action) {
        const alertPayload = {
          device_id: bedId,
          event: action,
          state: nextState,
          hr: hr,
          br: br,
          temp: temp,
          count: nextCount,
          line_n: nextLineN,
          reasons: nextReasons
        };
        // Cloudflare executes LINE alert dispatch directly
        await dispatchLineAlert(alertPayload, env).catch((err) => {
          console.error("Cloud FSM LINE dispatch err:", err);
        });
      }
    } catch (err) {
      console.error("Cloud FSM eval err:", err);
    }
  }

  return json({ ok: true, bed_id: bedId, status: entry.status, fsm: cloudFsmResult });
}

async function handleGetBedLive(request, env, url) {
  const bedId = normalizeBed(url.searchParams.get("bed_id") || url.searchParams.get("bed"));
  if (!bedId) {
    return json({ error: "missing bed_id" }, 400);
  }
  const now = Date.now();
  let entry = null;
  try {
    const row = await env.DB.prepare("SELECT status, vitals, updated_at, sender_id, is_abnormal FROM bed_live WHERE bed_id = ?").bind(bedId).first();
    if (row) {
      let vitals = null;
      try { vitals = JSON.parse(row.vitals); } catch (e) {}
      entry = {
        bed_id: bedId,
        status: row.status,
        vitals: vitals,
        updated_at: Number(row.updated_at),
        sender_id: row.sender_id,
        is_abnormal: row.is_abnormal
      };
    }
  } catch (e) {}

  let fsmInfo = null;
  try {
    const f = await env.DB.prepare(
      "SELECT state, abnormal_count, last_reasons, updated_at FROM bed_fsm WHERE bed_id = ?"
    ).bind(bedId).first();
    if (f && (!f.updated_at || now - Number(f.updated_at) <= 120000)) {
      fsmInfo = {
        state: f.state || "NORMAL",
        count: Number(f.abnormal_count) || 0,
        reasons: f.last_reasons || "",
      };
    }
  } catch (e) {}

  if (!entry || (now - entry.updated_at > 22000) || entry.status === "offline") {
    return json({ ok: true, bed_id: bedId, status: "offline", vitals: null, age_ms: entry ? now - entry.updated_at : null, fsm: fsmInfo });
  }

  return json({
    ok: true,
    bed_id: bedId,
    status: entry.status,
    vitals: entry.vitals,
    age_ms: now - entry.updated_at,
    sender_id: entry.sender_id || "default",
    is_abnormal: entry.is_abnormal,
    fsm: fsmInfo
  });
}

async function handleSimulatorPage(request, env) {
  const broker = {
    url: env.MQTT_WSS_URL || "",
    username: env.MQTT_USERNAME || "",
    password: env.MQTT_PASSWORD || "",
  };
  const cfg = await getBedConfig(env, "bed-02");
  const alertKey = env.ALERT_HOOK_KEY || "ab327effd06e6f751bed1a67ffa94e31";
  return new Response(simulatorPageHtml(broker, cfg, alertKey), {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

async function handleSimSeed(request, env) {
  const bedId = "bed-02";
  const nowMs = Date.now();
  const body = await request.json().catch(() => ({}));
  const days = Math.min(7, Math.max(1, parseInt(body.days || "7", 10) || 7));

  // Clear old bed-02 test history first so it's clean
  await env.DB.prepare("DELETE FROM vitals_history WHERE bed_id = ?").bind(bedId).run();

  const stmts = [];
  const totalHours = days * 24;
  // Generate realistic 30-min intervals across 7 days (plus denser 10-min points in last 3h)
  for (let minsAgo = totalHours * 60; minsAgo >= 0; minsAgo -= (minsAgo <= 180 ? 10 : 30)) {
    const tsMs = nowMs - minsAgo * 60 * 1000;
    const thaiHour = new Date(tsMs + 7 * 3600 * 1000).getUTCHours();
    // Simulate realistic bed occupancy: mostly night (21:00-07:00) + afternoon naps (13:00-15:00) + last 3h
    const isNight = thaiHour >= 21 || thaiHour <= 7;
    const isNap = thaiHour >= 13 && thaiHour <= 15;
    const isRecent = minsAgo <= 180;
    if (!isNight && !isNap && !isRecent) continue;

    // Deterministic realistic sleep cycle pattern
    const phase = (minsAgo % 90) / 90; // 90-min sleep cycle
    const isRestless = phase > 0.86;
    const isLight = !isRestless && phase > 0.62;

    const motionAvg = isRestless
      ? Number((56 + (minsAgo % 22)).toFixed(1))
      : isLight
        ? Number((22 + (minsAgo % 18)).toFixed(1))
        : Number((5 + (minsAgo % 9)).toFixed(1));
    const sleepState = motionAvg <= 15 ? "calm" : motionAvg <= 50 ? "light" : "restless";

    // Correlate XY position & shift with HR
    const xAvg = isRestless
      ? Number(((minsAgo % 2 === 0 ? 1 : -1) * (58 + (minsAgo % 14))).toFixed(1))
      : isLight
        ? Number((((minsAgo % 5) - 2) * 14).toFixed(1))
        : Number((((minsAgo % 3) - 1) * 6).toFixed(1));
    const yAvg = Number((84 + ((minsAgo % 7) - 3) * 4).toFixed(1));
    const xyShift = isRestless
      ? Number((26 + (minsAgo % 18)).toFixed(1))
      : isLight
        ? Number((13 + (minsAgo % 8)).toFixed(1))
        : Number((2.5 + (minsAgo % 5)).toFixed(1));

    const hrAvg = isRestless
      ? 92 + (minsAgo % 14)
      : isLight
        ? 76 + (minsAgo % 9)
        : 64 + (minsAgo % 8);
    const hrMin = Math.max(52, hrAvg - (isRestless ? 8 : 4));
    const hrMax = hrAvg + (isRestless ? 10 : 5);
    const brAvg = isRestless ? 20 + (minsAgo % 4) : isLight ? 16 + (minsAgo % 3) : 13 + (minsAgo % 3);
    const tempAvg = Number((36.3 + (isRestless ? 0.4 : 0) + ((minsAgo % 4) * 0.1)).toFixed(1));
    const isAlert = hrAvg > 120 || tempAvg > 38.5 ? 1 : 0;

    stmts.push(
      env.DB.prepare(
        `INSERT INTO vitals_history
         (bed_id, recorded_at, hr_avg, hr_min, hr_max, br_avg, br_min, br_max, temp_avg, temp_min, temp_max, presence_ratio, is_alert, motion_avg, sleep_state, x_avg, y_avg, xy_shift)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        bedId,
        new Date(tsMs).toISOString(),
        hrAvg, hrMin, hrMax,
        brAvg, Math.max(8, brAvg - 2), brAvg + 2,
        tempAvg, Number((tempAvg - 0.2).toFixed(1)), Number((tempAvg + 0.2).toFixed(1)),
        1.0, isAlert, motionAvg, sleepState, xAvg, yAvg, xyShift
      )
    );
  }

  // Execute in chunks of 80 statements
  for (let i = 0; i < stmts.length; i += 80) {
    await env.DB.batch(stmts.slice(i, i + 80));
  }
  return json({ ok: true, bed_id: bedId, days, inserted: stmts.length });
}

async function handleSimClear(request, env) {
  const bedId = "bed-02";
  await env.DB.batch([
    env.DB.prepare("DELETE FROM vitals_history WHERE bed_id = ?").bind(bedId),
    env.DB.prepare("DELETE FROM alert_events WHERE bed_id = ?").bind(bedId),
    env.DB.prepare("DELETE FROM bed_live WHERE bed_id = ?").bind(bedId),
    env.DB.prepare("DELETE FROM bed_fsm WHERE bed_id = ?").bind(bedId),
  ]);
  delete liveVitalsMemoryCache[bedId];
  delete bedAggregationState[bedId];
  return json({ ok: true, bed_id: bedId, cleared: true });
}

function simulatorPageHtml(broker, cfg, alertKey) {
  return `<!doctype html>
<html lang="th" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>กล่องจำลองเสมือน (ESP32-C6) — bed-02 | Passive Health</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&family=Noto+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
  <script src="/dash/mqtt.min.js"></script>
  <style>
    :root {
      --bg: #0f172a;
      --card-bg: #1e293b;
      --border: #334155;
      --text: #f8fafc;
      --muted: #94a3b8;
      --accent: #38bdf8;
    }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: "Noto Sans Thai", system-ui, sans-serif;
      min-height: 100vh;
      padding: 16px;
    }
    .device-card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: 0 10px 25px -5px rgba(0,0,0,0.5);
    }
    .mono { font-family: "JetBrains Mono", monospace; }
    .badge-fsm { font-size: 13px; font-weight: 700; padding: 6px 12px; border-radius: 8px; }
    .console-box {
      background: #020617;
      border: 1px solid #1e293b;
      border-radius: 10px;
      padding: 12px;
      height: 240px;
      overflow-y: auto;
      font-family: "JetBrains Mono", monospace;
      font-size: 12px;
      line-height: 1.5;
      color: #38bdf8;
    }
    .console-line-tx { color: #4ade80; }
    .console-line-alert { color: #f87171; font-weight: bold; }
    .console-line-warn { color: #fbbf24; }
    .console-line-info { color: #94a3b8; }
    .slider-val { font-size: 26px; font-weight: 700; }
    .range-input { accent-color: #38bdf8; }
    .pulse-dot {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #4ade80;
      box-shadow: 0 0 8px #4ade80;
    }
    .pulse-dot.off { background: #ef4444; box-shadow: none; }
  </style>
</head>
<body>
  <div class="container" style="max-width: 900px;">
    
    <!-- Multi-tab Conflict Warning Banner -->
    <div id="multiTabWarning" class="alert alert-warning text-center fw-bold shadow-lg py-2 mb-3" style="display:none; border:2px solid #eab308; cursor:pointer;" onclick="claimMasterTab('user_banner_click')">
      ⚠️ ตรวจพบว่าคุณเปิดแท็บจำลองบอร์ดไว้หลายหน้า แท็บนี้จึงหยุดส่งสัญญาณชั่วคราวเพื่อไม่ให้ตัวเลขสวิงชนกัน 
      <button class="btn btn-sm btn-warning ms-2 fw-bold text-dark"><i class="bi bi-play-circle me-1"></i>คลิกที่นี่เพื่อเปิดใช้งานแท็บนี้</button>
    </div>

    <!-- Top Header -->
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <div>
        <h4 class="mb-0 fw-bold d-flex align-items-center gap-2">
          <i class="bi bi-cpu text-info"></i>
          <span>บอร์ดจำลองฮาร์ดแวร์เสมือน</span>
          <span class="badge bg-primary mono">bed-02</span>
        </h4>
        <small class="text-secondary">เลียนแบบเฟิร์มแวร์ XIAO ESP32-C6 + เรดาร์ mmWave + MLX90640 จริงทุกประการ (แยกอิสระ ไม่แตะ bed-01)</small>
      </div>
      <div class="d-flex gap-2">
        <a href="/?bed=bed-02" target="_blank" class="btn btn-sm btn-outline-info">
          <i class="bi bi-phone me-1"></i>ดูจอมือถือ (bed-02)
        </a>
        <a href="/admin" target="_blank" class="btn btn-sm btn-outline-secondary">
          <i class="bi bi-speedometer2 me-1"></i>จอดูแล (Admin)
        </a>
      </div>
    </div>

    <!-- Hardware Status Bar -->
    <div class="device-card p-3 mb-3">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-3">
        <div class="d-flex align-items-center gap-3">
          <button class="btn btn-sm btn-success" id="btnPower" onclick="togglePower()">
            <i class="bi bi-power me-1"></i><span id="powerText">ไฟเลี้ยงบอร์ด: เปิด (ON)</span>
          </button>
          <div class="d-flex align-items-center gap-2 small">
            <span class="pulse-dot" id="dotMqtt"></span>
            <span id="textMqtt" class="text-muted">กำลังเชื่อมต่อ HiveMQ Cloud...</span>
          </div>
        </div>
        <div class="d-flex align-items-center gap-2">
          <span class="text-secondary small">FSM State:</span>
          <span id="badgeFsm" class="badge bg-success badge-fsm">ST_NORMAL</span>
        </div>
      </div>
    </div>

    <!-- Active Thresholds from Cloud -->
    <div class="device-card p-3 mb-3 border-secondary">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <span class="text-secondary small fw-bold"><i class="bi bi-cloud-arrow-down me-1"></i>เกณฑ์แจ้งเตือนปัจจุบัน (รับจาก Cloud D1 / MQTT):</span>
        <span class="badge bg-dark border text-info" id="thVerifyNote">ตรวจซ้ำ 5 ครั้ง (10 วินาที)</span>
      </div>
      <div class="row g-2 text-center small mono text-light">
        <div class="col-4 p-2 bg-dark rounded border border-secondary">
          <span class="text-danger fw-bold">หัวใจ:</span> <span id="thHr">45 - 120</span> BPM
        </div>
        <div class="col-4 p-2 bg-dark rounded border border-secondary">
          <span class="text-warning fw-bold">อุณหภูมิ:</span> <span id="thTemp">28.0 - 38.5</span> °C
        </div>
        <div class="col-4 p-2 bg-dark rounded border border-secondary">
          <span class="text-info fw-bold">การหายใจ:</span> <span id="thBr">8 - 28</span> ครั้ง/น.
        </div>
      </div>
    </div>

    <!-- Sensor Controls -->
    <div class="device-card p-4 mb-3">
      <div class="d-flex justify-content-between align-items-center mb-3">
        <h5 class="mb-0 fw-bold"><i class="bi bi-sliders me-2 text-info"></i>ปรับแต่งค่าเซ็นเซอร์สด (Sensor Knobs)</h5>
        <button class="btn btn-sm btn-outline-warning" onclick="resetToNormal()">
          <i class="bi bi-arrow-counterclockwise me-1"></i>คืนค่าปกติทั้งหมด
        </button>
      </div>

      <!-- Quick Scenario Presets -->
      <div class="mb-3">
        <div class="small text-secondary fw-bold mb-2"><i class="bi bi-lightning-charge me-1 text-warning"></i>จำลองสถานการณ์ด่วน (1-Click Scenarios):</div>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-outline-success" onclick="applyScenario('deep_sleep')">😴 หลับสบาย (กลางเตียง)</button>
          <button type="button" class="btn btn-sm btn-outline-info" onclick="applyScenario('turning')">🔄 พลิกตัว + หัวใจขึ้น</button>
          <button type="button" class="btn btn-sm btn-outline-warning" onclick="applyScenario('restless_edge')">⚠️ ชิดขอบ + กระสับกระส่าย</button>
          <button type="button" class="btn btn-sm btn-outline-danger" onclick="applyScenario('emergency_hr')">🚨 ฉุกเฉินหัวใจเต้นเร็ว</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" onclick="applyScenario('empty')">🛏️ เตียงว่าง</button>
        </div>
      </div>

      <!-- Presence Switch -->
      <div class="p-3 bg-dark rounded border border-secondary mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div>
          <span class="fw-bold d-block"><i class="bi bi-person-standing me-1 text-success"></i>เซ็นเซอร์เรดาร์ตรวจคน (Presence):</span>
          <small class="text-secondary" id="distNote">คนนอนบนเตียง ระยะตรวจจับ: 60.5 cm</small>
        </div>
        <div class="btn-group">
          <button type="button" class="btn btn-outline-success active" id="btnPr1" onclick="setPresence(1)">🛌 มีคนนอน (60 cm)</button>
          <button type="button" class="btn btn-outline-secondary" id="btnPr0" onclick="setPresence(0)">🛏️ เตียงว่าง (ไม่มีคน)</button>
        </div>
      </div>

      <div class="row g-3">
        <!-- Heart Rate -->
        <div class="col-md-4">
          <div class="p-3 bg-dark rounded border border-secondary h-100">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <label class="form-label mb-0 small text-danger fw-bold"><i class="bi bi-heart-pulse-fill me-1"></i>หัวใจ (HR)</label>
              <span class="text-secondary small">BPM</span>
            </div>
            <div class="text-center my-2">
              <span class="slider-val text-danger" id="valHrText">72</span>
            </div>
            <input type="range" class="form-range range-input mb-2" id="rngHr" min="30" max="200" value="72" oninput="onRangeChange('hr', this.value)">
            <div class="btn-group btn-group-sm w-100">
              <button class="btn btn-outline-secondary" onclick="setVal('hr', 72)">72 ปกติ</button>
              <button class="btn btn-outline-danger" onclick="setVal('hr', 135)">135 เต้นเร็ว</button>
              <button class="btn btn-outline-warning" onclick="setVal('hr', 40)">40 เต้นช้า</button>
            </div>
          </div>
        </div>

        <!-- Temperature -->
        <div class="col-md-4">
          <div class="p-3 bg-dark rounded border border-secondary h-100">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <label class="form-label mb-0 small text-warning fw-bold"><i class="bi bi-thermometer-half me-1"></i>ความร้อน (Temp)</label>
              <span class="text-secondary small">°C</span>
            </div>
            <div class="text-center my-2">
              <span class="slider-val text-warning" id="valTempText">36.5</span>
            </div>
            <input type="range" class="form-range range-input mb-2" id="rngTemp" min="25.0" max="42.0" step="0.1" value="36.5" oninput="onRangeChange('temp', this.value)">
            <div class="btn-group btn-group-sm w-100">
              <button class="btn btn-outline-secondary" onclick="setVal('temp', 36.5)">36.5 ปกติ</button>
              <button class="btn btn-outline-danger" onclick="setVal('temp', 39.2)">39.2 ไข้สูง</button>
              <button class="btn btn-outline-info" onclick="setVal('temp', 26.5)">26.5 ตัวเย็น</button>
            </div>
          </div>
        </div>

        <!-- Respiration -->
        <div class="col-md-4">
          <div class="p-3 bg-dark rounded border border-secondary h-100">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <label class="form-label mb-0 small text-info fw-bold"><i class="bi bi-lungs-fill me-1"></i>การหายใจ (BR)</label>
              <span class="text-secondary small">ครั้ง/นาที</span>
            </div>
            <div class="text-center my-2">
              <span class="slider-val text-info" id="valBrText">16</span>
            </div>
            <input type="range" class="form-range range-input mb-2" id="rngBr" min="0" max="50" value="16" oninput="onRangeChange('br', this.value)">
            <div class="btn-group btn-group-sm w-100">
              <button class="btn btn-outline-secondary" onclick="setVal('br', 16)">16 ปกติ</button>
              <button class="btn btn-outline-danger" onclick="setVal('br', 32)">32 หอบเร็ว</button>
              <button class="btn btn-outline-secondary" onclick="setVal('br', 0)">0 ไม่หายใจ</button>
            </div>
          </div>
        </div>
      </div>

      <!-- v2.0 Sleep Motion & XY Controls (for AI Analysis) -->
      <div class="row g-3 mt-1">
        <!-- Motion Score -->
        <div class="col-md-4">
          <div class="p-3 bg-dark rounded border border-secondary h-100">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <label class="form-label mb-0 small text-success fw-bold"><i class="bi bi-activity me-1"></i>การขยับตัว (Motion)</label>
              <span class="text-secondary small">0–100</span>
            </div>
            <div class="text-center my-2">
              <span class="slider-val text-success" id="valMotionText">8</span>
            </div>
            <input type="range" class="form-range range-input mb-2" id="rngMotion" min="0" max="100" value="8" oninput="onRangeChange('motion', this.value)">
            <div class="btn-group btn-group-sm w-100">
              <button class="btn btn-outline-success" onclick="setVal('motion', 8)">8 นิ่ง</button>
              <button class="btn btn-outline-info" onclick="setVal('motion', 32)">32 พลิกตัว</button>
              <button class="btn btn-outline-warning" onclick="setVal('motion', 74)">74 ดิ้นแรง</button>
            </div>
          </div>
        </div>

        <!-- X Position -->
        <div class="col-md-4">
          <div class="p-3 bg-dark rounded border border-secondary h-100">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <label class="form-label mb-0 small text-primary fw-bold"><i class="bi bi-arrows-expand-vertical me-1"></i>พิกัดซ้าย–ขวา (X)</label>
              <span class="text-secondary small">ซม.</span>
            </div>
            <div class="text-center my-2">
              <span class="slider-val text-primary" id="valXText">0</span>
            </div>
            <input type="range" class="form-range range-input mb-2" id="rngX" min="-100" max="100" value="0" oninput="onRangeChange('x', this.value)">
            <div class="btn-group btn-group-sm w-100">
              <button class="btn btn-outline-warning" onclick="setVal('x', -65)">-65 ขอบซ้าย</button>
              <button class="btn btn-outline-secondary" onclick="setVal('x', 0)">0 กลาง</button>
              <button class="btn btn-outline-warning" onclick="setVal('x', 65)">+65 ขอบขวา</button>
            </div>
          </div>
        </div>

        <!-- Y Position -->
        <div class="col-md-4">
          <div class="p-3 bg-dark rounded border border-secondary h-100">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <label class="form-label mb-0 small text-light fw-bold"><i class="bi bi-rulers me-1"></i>ระยะห่าง (Y)</label>
              <span class="text-secondary small">ซม.</span>
            </div>
            <div class="text-center my-2">
              <span class="slider-val text-light" id="valYText">85</span>
            </div>
            <input type="range" class="form-range range-input mb-2" id="rngY" min="30" max="200" value="85" oninput="onRangeChange('y', this.value)">
            <div class="btn-group btn-group-sm w-100">
              <button class="btn btn-outline-success" onclick="setVal('y', 85)">85 แม่นสุด</button>
              <button class="btn btn-outline-secondary" onclick="setVal('y', 135)">135 ไกล</button>
              <button class="btn btn-outline-info" onclick="setVal('y', 175)">175 นอกระยะ</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Test History Seeder & DB Clear (bed-02 only) -->
      <div class="mt-3 p-3 bg-dark rounded border border-secondary d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div>
          <span class="fw-bold small text-info d-block"><i class="bi bi-database-fill-gear me-1"></i>เครื่องมือเทสกราฟ 1–7 วัน & AI สรุปสุขภาพ (เฉพาะ bed-02)</span>
          <small class="text-secondary" id="seedStatusText">กดสร้างข้อมูลจำลอง 7 วัน (พร้อมค่า XY + การนอน + หัวใจ) เพื่อเทสกราฟและ LINE AI ได้ทันที</small>
        </div>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-sm btn-info fw-bold text-dark" id="btnSeed7d" onclick="seedTestData(7)">
            <i class="bi bi-magic me-1"></i>สร้างข้อมูลจำลอง 7 วัน
          </button>
          <button type="button" class="btn btn-sm btn-outline-danger" id="btnClearSim" onclick="clearSimData()">
            <i class="bi bi-trash me-1"></i>ล้างข้อมูล bed-02
          </button>
        </div>
      </div>

      <!-- Live Delta Evaluation Hint -->
      <div class="mt-3 p-2 bg-dark rounded border border-secondary text-center small" id="deltaNotice">
        <span class="text-success"><i class="bi bi-check-circle me-1"></i>ค่าอยู่ในเกณฑ์ปกติ (ST_NORMAL)</span>
      </div>
    </div>

    <!-- Serial Monitor (UART 115200) -->
    <div class="device-card p-3 mb-4">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <span class="small fw-bold mono text-secondary"><i class="bi bi-terminal me-1"></i>Serial Monitor (UART 115200 baud)</span>
        <button class="btn btn-sm btn-outline-secondary py-0 px-2 small" onclick="clearConsole()">ล้างหน้าจอ</button>
      </div>
      <div class="console-box" id="serialConsole"></div>
    </div>

  </div>

  <script>
    const DEVICE_ID = "bed-02";
    const BROKER = ${JSON.stringify(broker)};
    let TH = ${JSON.stringify(cfg || {})};
    const ALERT_KEY = ${JSON.stringify(alertKey)};

    // Instance Lock to prevent multiple simulator tabs clashing
    const SIM_INSTANCE_ID = "sim_" + Math.random().toString(36).substring(2, 9);
    let isPrimaryTab = true;

    const simChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("bed02_sim_lock") : null;

    function claimMasterTab(source) {
      isPrimaryTab = true;
      localStorage.setItem("quiet_bed02_active_sim_id", SIM_INSTANCE_ID);
      localStorage.setItem("quiet_bed02_active_sim_ts", Date.now().toString());
      if (simChannel) {
        simChannel.postMessage({ type: "CLAIM_MASTER", id: SIM_INSTANCE_ID, source });
      }
      updateInstanceUI();
      log("⚡ แท็บนี้ถูกตั้งเป็นตัวส่งสัญญาณหลัก (Primary Active Instance)", "info");
    }

    function syncKnobsToOtherTabs() {
      const state = { hr: targetHr, temp: targetTemp, br: targetBr, presence: targetPresence };
      try {
        localStorage.setItem("quiet_bed02_knobs", JSON.stringify(state));
      } catch (e) {}
      if (simChannel) {
        simChannel.postMessage({ type: "SYNC_KNOBS", state });
      }
    }

    function applyKnobState(state) {
      if (!state) return;
      if (typeof state.hr === "number") {
        targetHr = state.hr;
        const el = document.getElementById("rngHr");
        if (el) el.value = targetHr;
        const txt = document.getElementById("valHrText");
        if (txt) txt.textContent = targetHr;
      }
      if (typeof state.temp === "number") {
        targetTemp = state.temp;
        const el = document.getElementById("rngTemp");
        if (el) el.value = targetTemp;
        const txt = document.getElementById("valTempText");
        if (txt) txt.textContent = targetTemp.toFixed(1);
      }
      if (typeof state.br === "number") {
        targetBr = state.br;
        const el = document.getElementById("rngBr");
        if (el) el.value = targetBr;
        const txt = document.getElementById("valBrText");
        if (txt) txt.textContent = targetBr;
      }
      if (typeof state.presence === "number") {
        targetPresence = state.presence;
        const p1 = document.getElementById("btnPr1");
        const p0 = document.getElementById("btnPr0");
        if (p1) p1.className = targetPresence ? "btn btn-outline-success active" : "btn btn-outline-secondary";
        if (p0) p0.className = !targetPresence ? "btn btn-outline-danger active" : "btn btn-outline-secondary";
        const note = document.getElementById("distNote");
        if (note) note.textContent = targetPresence ? "คนนอนบนเตียง ระยะตรวจจับ: 60.5 cm" : "เตียงว่าง ไม่มีคนบนเตียง ระยะ: 0 cm";
      }
    }

    if (simChannel) {
      simChannel.onmessage = (e) => {
        if (!e.data) return;
        if (e.data.type === "CLAIM_MASTER" && e.data.id !== SIM_INSTANCE_ID) {
          if (isPrimaryTab) {
            isPrimaryTab = false;
            log("⚠️ มีหน้าจำลองแท็บอื่นเปิดใช้งาน แท็บนี้จึงหยุดส่งสัญญาณเพื่อไม่ให้ตัวเลขสวิง", "warn");
            updateInstanceUI();
          }
        } else if (e.data.type === "SYNC_KNOBS" && e.data.state) {
          applyKnobState(e.data.state);
        }
      };
    }

    window.addEventListener("storage", (e) => {
      if (e.key === "quiet_bed02_active_sim_id" && e.newValue !== SIM_INSTANCE_ID) {
        if (isPrimaryTab) {
          isPrimaryTab = false;
          log("⚠️ มีหน้าจำลองแท็บอื่นทำงานอยู่ แท็บนี้จึงหยุดส่งสัญญาณเพื่อไม่ให้ตัวเลขสวิง", "warn");
          updateInstanceUI();
        }
      } else if (e.key === "quiet_bed02_knobs" && e.newValue) {
        try {
          applyKnobState(JSON.parse(e.newValue));
        } catch (err) {}
      }
    });

    window.addEventListener("focus", () => {
      claimMasterTab("window_focus");
      syncConfigFromCloud();
    });

    window.addEventListener("pointerdown", () => {
      if (!isPrimaryTab) claimMasterTab("pointerdown");
    });

    window.addEventListener("touchstart", () => {
      if (!isPrimaryTab) claimMasterTab("touchstart");
    });

    document.addEventListener("click", () => {
      if (!isPrimaryTab) claimMasterTab("document_click");
    });

    function updateInstanceUI() {
      const banner = document.getElementById("multiTabWarning");
      if (banner) {
        banner.style.display = isPrimaryTab ? "none" : "block";
      }
    }

    claimMasterTab("initial_load");

    // Dynamic Cloud Threshold Sync (keeps FSM and UI in sync with D1 even if MQTT drops)
    async function syncConfigFromCloud() {
      try {
        const res = await fetch("/api/bed/config?bed_id=" + DEVICE_ID);
        if (!res.ok) return;
        const data = await res.json();
        if (data.ok && data.config) {
          const oldHr = TH.hr_min + "-" + TH.hr_max;
          TH = { ...TH, ...data.config };
          updateThresholdDisplay();
          const newHr = TH.hr_min + "-" + TH.hr_max;
          if (oldHr !== newHr) {
            log("🔄 เกณฑ์เฝ้าระวังอัปเดตจาก Cloud D1: HR " + newHr + " BPM", "warn");
          }
        }
      } catch (e) {}
    }
    setInterval(syncConfigFromCloud, 4000);
    syncConfigFromCloud();

    // State Variables
    let isPowerOn = true;
    let targetPresence = 1;
    let targetHr = 72;
    let targetTemp = 36.5;
    let targetBr = 16;
    let targetMotion = 8;
    let targetX = 0;
    let targetY = 85;
    let tickCount = 0;

    // FSM State Machine (Matches C++ firmware enum AlertState)
    let fsmState = "NORMAL"; // "NORMAL" | "PENDING" | "ALERTING"
    let abnormalCount = 0;
    let enteredMs = 0;
    let lastLineMs = 0;
    let lastReasons = "";

    function log(msg, type = "info") {
      const el = document.getElementById("serialConsole");
      if (!el) return;
      const time = new Date().toTimeString().split(" ")[0] + "." + String(Date.now() % 1000).padStart(3, "0");
      const d = document.createElement("div");
      if (type === "tx") d.className = "console-line-tx";
      else if (type === "alert") d.className = "console-line-alert";
      else if (type === "warn") d.className = "console-line-warn";
      else d.className = "console-line-info";
      d.textContent = \`[\${time}] [\${DEVICE_ID}] \${msg}\`;
      el.appendChild(d);
      el.scrollTop = el.scrollHeight;
    }

    function clearConsole() {
      const el = document.getElementById("serialConsole");
      if (el) el.innerHTML = "";
    }

    // Connect MQTT via WSS
    let mqttClient = null;

    function initMqttClient() {
      if (mqttClient) {
        try { mqttClient.end(true); } catch (e) {}
        mqttClient = null;
      }
      if (!isPowerOn) return;

      let simClientId = sessionStorage.getItem("sim_client_id");
      if (!simClientId) {
        simClientId = "sim-" + DEVICE_ID + "-" + Math.random().toString(16).slice(2, 6);
        sessionStorage.setItem("sim_client_id", simClientId);
      }
      log("Connecting to HiveMQ Cloud (clientId: " + simClientId + ")...", "info");

      try {
        mqttClient = mqtt.connect(BROKER.url, {
          username: BROKER.username,
          password: BROKER.password,
          clientId: simClientId,
          protocolVersion: 4,
          clean: true,
          keepalive: 30,
          connectTimeout: 20000,
          reconnectPeriod: 8000
        });

        mqttClient.on("connect", () => {
          document.getElementById("dotMqtt").className = "pulse-dot";
          document.getElementById("textMqtt").textContent = "HiveMQ Cloud: เชื่อมต่อแล้ว (ONLINE)";
          log("✅ MQTT connected! Publishing device status: online", "tx");
          mqttClient.publish("health/" + DEVICE_ID + "/status", "online", { retain: true });
          mqttClient.subscribe("health/" + DEVICE_ID + "/config");
          log("Subscribed to: health/" + DEVICE_ID + "/config", "info");
        });

        mqttClient.on("message", (topic, payload) => {
          if (topic.endsWith("/config")) {
            try {
              const newCfg = JSON.parse(payload.toString());
              TH = { ...TH, ...newCfg };
              updateThresholdDisplay();
              log("📥 Received updated config from Cloud: " + JSON.stringify(newCfg), "warn");
            } catch (e) {}
          }
        });

        mqttClient.on("offline", () => {
          document.getElementById("dotMqtt").className = "pulse-dot off";
          document.getElementById("textMqtt").textContent = "HiveMQ Cloud: ขาดการเชื่อมต่อ (OFFLINE)";
        });

        mqttClient.on("reconnect", () => {
          log("กำลังพยายามเชื่อมต่อใหม่...", "info");
        });

        mqttClient.on("error", (err) => {
          log("MQTT Error: " + err.message, "warn");
        });
      } catch (err) {
        log("MQTT init failed: " + err.message, "warn");
      }
    }

    if (typeof mqtt !== "undefined" && BROKER && BROKER.url) {
      initMqttClient();
    } else {
      log("MQTT.js or BROKER.url not available", "warn");
    }

    function updateThresholdDisplay() {
      const hrMin = Number(TH.hr_min) || 45;
      const hrMax = Number(TH.hr_max) || 120;
      const tempMin = Number(TH.temp_min) || 28.0;
      const tempMax = Number(TH.temp_max) || 38.5;
      const brMin = Number(TH.breath_min) || 8;
      const brMax = Number(TH.breath_max) || 28;
      const vCount = Number(TH.verify_count) || 5;
      const vSec = Number(TH.verify_sec) || 10;

      document.getElementById("thHr").textContent = \`\${hrMin} - \${hrMax}\`;
      document.getElementById("thTemp").textContent = \`\${tempMin.toFixed(1)} - \${tempMax.toFixed(1)}\`;
      document.getElementById("thBr").textContent = \`\${brMin} - \${brMax}\`;
      document.getElementById("thVerifyNote").textContent = \`ตรวจซ้ำ \${vCount} ครั้ง (\${vSec} วินาที)\`;
    }

    function togglePower() {
      isPowerOn = !isPowerOn;
      const btn = document.getElementById("btnPower");
      const text = document.getElementById("powerText");
      if (isPowerOn) {
        btn.className = "btn btn-sm btn-success";
        text.textContent = "ไฟเลี้ยงบอร์ด: เปิด (ON)";
        log("⚡ Board powered ON. Connecting...", "info");
        fetch("/api/bed/live", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bed_id: DEVICE_ID, status: "online", vitals: null })
        }).catch(() => {});
        initMqttClient();
      } else {
        btn.className = "btn btn-sm btn-danger";
        text.textContent = "ไฟเลี้ยงบอร์ด: ปิด (OFF)";
        fetch("/api/bed/live", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bed_id: DEVICE_ID, status: "offline", vitals: null })
        }).catch(() => {});
        if (mqttClient) {
          mqttClient.publish("health/" + DEVICE_ID + "/status", "offline", { retain: true });
          setTimeout(() => {
            try { mqttClient.end(true); } catch (e) {}
            mqttClient = null;
          }, 300);
        }
        log("🔌 Board powered OFF. Clean disconnected.", "warn");
        document.getElementById("badgeFsm").className = "badge bg-secondary badge-fsm";
        document.getElementById("badgeFsm").textContent = "OFFLINE";
        document.getElementById("dotMqtt").className = "pulse-dot off";
        document.getElementById("textMqtt").textContent = "ไฟบอร์ดปิดอยู่ (OFFLINE)";
      }
    }

    function setPresence(val) {
      claimMasterTab("setPresence");
      targetPresence = val ? 1 : 0;
      document.getElementById("btnPr1").className = targetPresence ? "btn btn-outline-success active" : "btn btn-outline-secondary";
      document.getElementById("btnPr0").className = !targetPresence ? "btn btn-outline-danger active" : "btn btn-outline-secondary";
      document.getElementById("distNote").textContent = targetPresence ? "คนนอนบนเตียง ระยะตรวจจับ: 60.5 cm" : "เตียงว่าง ไม่มีคนบนเตียง ระยะ: 0 cm";
      log("mmWave Radar set: " + (targetPresence ? "Occupied (60.5 cm)" : "Empty bed (0 cm)"), "info");
      syncKnobsToOtherTabs();
      stepHardware();
    }

    function setVal(type, val) {
      claimMasterTab("setVal_" + type);
      if (type === "hr") {
        targetHr = Number(val);
        document.getElementById("rngHr").value = targetHr;
        document.getElementById("valHrText").textContent = targetHr;
      } else if (type === "temp") {
        targetTemp = Number(val);
        document.getElementById("rngTemp").value = targetTemp;
        document.getElementById("valTempText").textContent = targetTemp.toFixed(1);
      } else if (type === "br") {
        targetBr = Number(val);
        document.getElementById("rngBr").value = targetBr;
        document.getElementById("valBrText").textContent = targetBr;
      } else if (type === "motion") {
        targetMotion = Number(val);
        document.getElementById("rngMotion").value = targetMotion;
        document.getElementById("valMotionText").textContent = targetMotion;
      } else if (type === "x") {
        targetX = Number(val);
        document.getElementById("rngX").value = targetX;
        document.getElementById("valXText").textContent = targetX;
      } else if (type === "y") {
        targetY = Number(val);
        document.getElementById("rngY").value = targetY;
        document.getElementById("valYText").textContent = targetY;
      }
      log(\`Set \${type.toUpperCase()}: \${val}\`, "info");
      syncKnobsToOtherTabs();
      stepHardware();
    }

    function onRangeChange(type, val) {
      claimMasterTab("range_" + type);
      if (type === "hr") {
        targetHr = Number(val);
        document.getElementById("valHrText").textContent = targetHr;
      } else if (type === "temp") {
        targetTemp = Number(val);
        document.getElementById("valTempText").textContent = Number(val).toFixed(1);
      } else if (type === "br") {
        targetBr = Number(val);
        document.getElementById("valBrText").textContent = targetBr;
      } else if (type === "motion") {
        targetMotion = Number(val);
        document.getElementById("valMotionText").textContent = targetMotion;
      } else if (type === "x") {
        targetX = Number(val);
        document.getElementById("valXText").textContent = targetX;
      } else if (type === "y") {
        targetY = Number(val);
        document.getElementById("valYText").textContent = targetY;
      }
      syncKnobsToOtherTabs();
      stepHardware();
    }

    function applyScenario(name) {
      claimMasterTab("scenario_" + name);
      if (name === "deep_sleep") {
        setPresence(1); setVal("hr", 66); setVal("temp", 36.4); setVal("br", 14);
        setVal("motion", 6); setVal("x", 0); setVal("y", 85);
        log("😴 Scenario: หลับสบาย กลางเตียง (HR 66 / Motion 6 / X:0 Y:85)", "tx");
      } else if (name === "turning") {
        setPresence(1); setVal("hr", 92); setVal("temp", 36.7); setVal("br", 19);
        setVal("motion", 40); setVal("x", 28); setVal("y", 95);
        log("🔄 Scenario: พลิกตัว + หัวใจขึ้น (HR 92 / Motion 40 / X:28 Y:95)", "warn");
      } else if (name === "restless_edge") {
        setPresence(1); setVal("hr", 104); setVal("temp", 36.9); setVal("br", 22);
        setVal("motion", 74); setVal("x", -65); setVal("y", 105);
        log("⚠️ Scenario: ชิดขอบซ้าย + กระสับกระส่าย (HR 104 / Motion 74 / X:-65 Y:105)", "warn");
      } else if (name === "emergency_hr") {
        setPresence(1); setVal("hr", 138); setVal("temp", 37.2); setVal("br", 26);
        setVal("motion", 14); setVal("x", 0); setVal("y", 85);
        log("🚨 Scenario: ฉุกเฉินหัวใจเต้นเร็วขณะนอนนิ่ง (HR 138 -> ทดสอบ LINE Alert)", "alert");
      } else if (name === "empty") {
        setPresence(0); setVal("motion", 0); setVal("x", 0); setVal("y", 0);
        log("🛏️ Scenario: เตียงว่าง (ไม่มีคนบนเตียง)", "info");
      }
    }

    async function seedTestData(days) {
      const btn = document.getElementById("btnSeed7d");
      const status = document.getElementById("seedStatusText");
      if (btn) btn.disabled = true;
      if (status) status.textContent = "⏳ กำลังสร้างข้อมูลจำลอง " + days + " วันลง Cloudflare D1...";
      try {
        const res = await fetch("/api/sim/seed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ days })
        });
        const d = await res.json();
        if (d && d.ok) {
          if (status) status.textContent = "✅ สร้างข้อมูลจำลอง " + days + " วันสำเร็จ (" + d.inserted + " จุดข้อมูล พร้อมค่า XY + การนอน + หัวใจ) — ลองเปิดกราฟหรือกด AI ใน LINE ได้เลย!";
          log("🌱 Seeded " + d.inserted + " realistic 7-day history points for bed-02 (with XY + Motion + HR)", "tx");
        } else {
          if (status) status.textContent = "❌ สร้างข้อมูลไม่สำเร็จ";
        }
      } catch (e) {
        if (status) status.textContent = "❌ Error: " + e.message;
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function clearSimData() {
      const btn = document.getElementById("btnClearSim");
      const status = document.getElementById("seedStatusText");
      if (btn) btn.disabled = true;
      try {
        const res = await fetch("/api/sim/clear", { method: "POST" });
        const d = await res.json();
        if (d && d.ok) {
          if (status) status.textContent = "🧹 ล้างข้อมูลประวัติ + แจ้งเตือน + FSM ของ bed-02 เรียบร้อยแล้ว";
          log("🧹 Cleared all DB history, alerts, live cache, and FSM for bed-02", "warn");
        }
      } catch (e) {
        if (status) status.textContent = "❌ Error: " + e.message;
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function resetToNormal() {
      claimMasterTab("resetToNormal");
      targetPresence = 1;
      targetHr = 72;
      targetTemp = 36.5;
      targetBr = 16;
      targetMotion = 8;
      targetX = 0;
      targetY = 85;
      setPresence(1);
      setVal("hr", 72);
      setVal("temp", 36.5);
      setVal("br", 16);
      setVal("motion", 8);
      setVal("x", 0);
      setVal("y", 85);
      log("Reset all sensors to NORMAL baseline (72 / 36.5 / 16 / Motion 8 / X:0 Y:85)", "info");
      syncKnobsToOtherTabs();
      stepHardware();
    }

    // Main Hardware Loop: runs every 1000ms
    setInterval(stepHardware, 1000);

    function stepHardware() {
      if (!isPowerOn) return;
      if (!isPrimaryTab) return; // Halt sending if another simulator tab is active!
      tickCount++;

      let hr = targetHr;
      let temp = targetTemp;
      let br = targetBr;
      let presence = targetPresence;
      let valid = presence ? 1 : 0;
      let simMotion = 0;
      let simX = 0;
      let simY = 0;
      let dist = 0;

      // Realistic sine variation + XY wiggle proportional to Motion Score
      if (presence === 1) {
        if (hr > 0) hr = Math.round(hr + Math.sin(tickCount * 0.1) * 1.5 + (Math.random() - 0.5));
        if (br > 0) br = Math.round(br + Math.sin(tickCount * 0.08) * 0.8 + (Math.random() - 0.5));
        if (temp > 0) temp = Number((temp + Math.sin(tickCount * 0.03) * 0.05).toFixed(1));
        simMotion = Number(Math.max(0, Math.min(100, targetMotion + Math.sin(tickCount * 0.25) * 3 + (Math.random() - 0.5) * 2)).toFixed(1));
        const wiggle = targetMotion > 50 ? 10 : targetMotion > 20 ? 5 : 1.0;
        simX = Number((targetX + Math.sin(tickCount * 0.35) * wiggle).toFixed(1));
        simY = Number(Math.max(20, targetY + Math.cos(tickCount * 0.25) * (wiggle * 0.6)).toFixed(1));
        dist = Number(Math.hypot(simX, simY).toFixed(1));
      } else {
        hr = 0;
        br = 0;
        temp = 28.0;
        dist = 0;
      }

      // 1. Dual-Path TX (v2.0 15-element raw telemetry packet):
      // [presence, distance_cm, hr, br, valid, mlx_ok, t_min, t_max, t_avg, t_roi, hot_n, heat_span, motion_score, x_cm, y_cm]
      const packet = [
        presence, dist, hr, br, valid, 1, 31.5,
        Number((temp + 0.8).toFixed(1)), 35.2, temp,
        presence ? 45 : 0, presence ? 3.5 : 0.5, simMotion, simX, simY
      ];

      // Path A: MQTT Push
      if (mqttClient && mqttClient.connected) {
        mqttClient.publish("health/" + DEVICE_ID + "/vitals", JSON.stringify(packet));
      }

      // Path B: Direct Cloudflare Workers Edge Live Sync
      fetch("/api/bed/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bed_id: DEVICE_ID, status: "online", vitals: packet, sender_id: SIM_INSTANCE_ID })
      }).then(async (res) => {
        if (res.status === 409) {
          if (isPrimaryTab) {
            isPrimaryTab = false;
            log("⚠️ มีแท็บจำลองบอร์ดอื่นทำงานอยู่ แท็บนี้จึงหยุดส่งเพื่อไม่ให้ตัวเลขสวิง", "warn");
            updateInstanceUI();
          }
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (data && data.fsm) {
          updateCloudFsmUI(data.fsm, hr, temp, br);
        }
      }).catch(() => {});

      log(\`TX -> [pr:\${presence}, hr:\${hr}, br:\${br}, temp:\${temp}°C, mot:\${simMotion}, xy:(\${simX},\${simY})]\` + (mqttClient && mqttClient.connected ? " (MQTT+Edge)" : " (Edge)"), "tx");
    }

    function updateCloudFsmUI(fsm, hr, temp, br) {
      if (!fsm) return;
      const badgeFsm = document.getElementById("badgeFsm");
      const deltaNotice = document.getElementById("deltaNotice");

      if (fsm.state === "NORMAL") {
        badgeFsm.className = "badge bg-success badge-fsm";
        badgeFsm.textContent = "ST_NORMAL";
        deltaNotice.innerHTML = \`<span class="text-success"><i class="bi bi-check-circle me-1"></i>ค่าอยู่ในเกณฑ์ปกติ (ST_NORMAL) | ชีพจร: \${hr} BPM, อุณหภูมิ: \${temp}°C [Cloudflare ควบคุม]</span>\`;
        if (fsm.action === "RECOVER") {
          log("[Cloudflare Brain] ✅ ค่าฟื้นตัวปกติ: Cloudflare สั่งส่ง RECOVER แจ้งเตือนเข้า LINE เรียบร้อย", "tx");
        }
      } else if (fsm.state === "PENDING") {
        badgeFsm.className = "badge bg-warning text-dark badge-fsm";
        badgeFsm.textContent = \`ST_PENDING (\${fsm.count}/\${TH.verify_count || 5})\`;
        deltaNotice.innerHTML = \`<span class="text-warning fw-bold">⚠️ Cloudflare ตรวจซ้ำ: \${fsm.reasons} (\${fsm.count}/\${TH.verify_count || 5} ครั้ง)</span>\`;
        log(\`[Cloudflare Brain] ⏳ ST_PENDING n=\${fsm.count} | \${fsm.reasons}\`, "warn");
      } else if (fsm.state === "ALERTING") {
        badgeFsm.className = "badge bg-danger badge-fsm animate-pulse";
        badgeFsm.textContent = "🚨 ST_ALERTING";
        deltaNotice.innerHTML = \`<span class="badge bg-danger p-2 fs-6">🚨 Cloudflare ตรวจพบหลุดเกณฑ์ ส่งแจ้งเตือนฉุกเฉินเข้า LINE เรียบร้อย! (\${fsm.reasons})</span>\`;
        if (fsm.action === "ENTER") {
          log(\`[Cloudflare Brain] 🚨 ST_ALERTING -> Cloudflare ตัดสินใจส่ง LINE Alert สำเร็จ! (\${fsm.reasons})\`, "alert");
        } else if (fsm.action === "REPEAT") {
          log(\`[Cloudflare Brain] 🔁 Repeating LINE alert ส่งซ้ำโดย Cloudflare (\${fsm.reasons})\`, "alert");
        }
      }
    }

    updateThresholdDisplay();
  </script>
</body>
</html>`;
}

