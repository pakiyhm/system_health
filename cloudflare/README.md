# Quiet Health on Cloudflare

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

Flash the C6 first. Admin opens `/admin`, waits until the id appears from MQTT, then adds it. Family uses `/` with LINE Login only after that add. Set the LINE Official Account Rich Menu to `/` in LINE Manager, not in this repo.

## Board

In `firmware/xiao_c6_radar/config.h`:

```c
#define ALERT_HOOK_HOST "quiet-health.YOUR_SUBDOMAIN.workers.dev"
#define ALERT_HOOK_PATH "/alert"
#define ALERT_HOOK_KEY "same-as-secret"
```

Flash the C6. Empty `ALERT_HOOK_HOST` skips LINE (dashboard still live).
