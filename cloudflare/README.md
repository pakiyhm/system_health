# Passive Health on Cloudflare

Worker stores LINE Login users in D1 and sends Alert pushes. No OA broadcast.

## One-time setup

```bash
cd cloudflare
npx wrangler login
npx wrangler d1 create quiet-health
```

Paste the printed `database_id` into `wrangler.toml`.

```bash
npx wrangler d1 execute quiet-health --file=schema.sql --remote
cp .dev.vars.example .dev.vars
```

Create a **LINE Login** channel under the **same provider** as the Messaging API bot.

Callback URL:

`https://<name>.<subdomain>.workers.dev/callback`

Secrets:

```bash
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler secret put LINE_LOGIN_CHANNEL_ID
npx wrangler secret put LINE_LOGIN_CHANNEL_SECRET
npx wrangler secret put LINE_LOGIN_CALLBACK
npx wrangler secret put ALERT_HOOK_KEY
npx wrangler secret put ADMIN_PASS
npx wrangler secret put MQTT_WSS_URL
npx wrangler secret put MQTT_USERNAME
npx wrangler secret put MQTT_PASSWORD
```

```bash
npx wrangler deploy
```

## Endpoints & Flow

- `/` — **Family Bed View (Rich Menu Destination):**
  - If not bound: Prompts user to log in with LINE and bind a bed ID (e.g. `bed-01`).
  - If bound: Displays dedicated live patient monitoring for their bed, live vitals, and a 24-hour trend chart.
- `/admin` — **Admin Caregiver Dashboard:**
  - Real-time multi-bed monitor via MQTT WSS.
  - Controls thresholds, aggregates 1-minute vitals downsampled into D1, and has manual / test LINE alert buttons.
- `/api/vitals/history?bed_id=bed-01&hours=24` — Returns 24-hour aggregated trend data.
- `/admin/api/vitals/aggregate` — Ingests 1-minute downsampled vitals into D1.
- `/admin/api/alert/manual` — Triggers manual/test LINE push alerts from the admin panel.
- `/alert` — Webhook for edge firmware alerts (only sends pushes on critical threshold breaches; online spam filtered out).

## Board

In `firmware/xiao_c6_radar/config.h`:

```c
#define ALERT_HOOK_HOST "quiet-health.YOUR_SUBDOMAIN.workers.dev"
#define ALERT_HOOK_PATH "/alert"
#define ALERT_HOOK_KEY "same-as-secret"
```

Flash the C6. Empty `ALERT_HOOK_HOST` skips LINE (dashboard still live).
