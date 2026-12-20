# Cloudflare Dashboard Deployment Bundle

This release contains a single-file production bundle that can be pasted into the Cloudflare Workers online editor. The build is produced from the release tag with Wrangler's Cloudflare-aware bundler. It does not deploy to Cloudflare automatically.

## Release assets

- `worker.js` — the standalone Worker entry point. Paste the entire file into the dashboard editor.
- `schema.sql` — bootstrap SQL for a fresh D1 database. Runtime code also creates feature-specific tables as needed; this file is not a versioned migration system.
- `CLOUDFLARE-DASHBOARD-SETUP.md` — this setup guide.
- `build-info.json` — tag, source commit, bundle size, and SHA-256.
- `worker.js.map` — source map, when emitted by Wrangler.

## 1. Create the Worker from Hello World

1. Open **Cloudflare Dashboard → Workers & Pages**.
2. Select **Create application** and choose **Start with Hello World**.
3. Enter a Worker name and deploy the starter Worker once.
4. Open the new Worker and select **Edit code**.
5. Replace the starter contents of `worker.js` with the complete contents of the release asset `worker.js`.
6. Save and deploy the edited Worker.

The JavaScript bundle is self-contained: it includes the project's local modules. Do not paste `src/index.js` from the repository; use the generated release asset.

## 2. Create and bind a new D1 database

Do not connect a new installation to another operator's production database.

1. Open **D1 SQL Database** in the Cloudflare dashboard and create a database for this installation.
2. Open that database's console and execute the contents of the release asset `schema.sql`.
3. Return to **Workers & Pages → your Worker → Settings/Bindings**.
4. Add a **D1 database** binding with the exact variable name `DB`, then select the database created above.
5. Save the binding changes and redeploy the Worker.

Cloudflare's dashboard flow uses the Worker's Bindings tab to attach a D1 database. The binding name is part of the application interface and must remain `DB`.

## 3. Configure variables and secrets

Open the Worker's **Settings → Variables and Secrets** area. Add the following values for your own Telegram bot:

| Name | Type | Required | Value |
|---|---|---:|---|
| `BOT_TOKEN` | Secret | Yes | Token from BotFather |
| `WEBHOOK_SECRET` | Secret | Yes | A newly generated random secret |
| `BOT_ID` | Variable | Yes | Numeric ID of your bot |
| `SUPERUSER_IDS` | Variable | Yes | Owner/Sudo Telegram numeric user ID(s), comma-separated |
| `TIMEZONE` | Variable | Optional | `Asia/Tehran` |

There is no built-in Owner/Sudo fallback. Every installation that needs global administration must configure `SUPERUSER_IDS`; if it is missing or empty, no account receives global Owner/Sudo privileges. Use only IDs belonging to accounts that should administer this Worker.

For an existing production Worker, configure `SUPERUSER_IDS` in Cloudflare Dashboard → **Workers & Pages → Worker → Settings → Variables and Secrets** before deploying a version that removes the old fallback. Include the current production owner's ID and verify access to the global administration panel before continuing. This migration must be completed before the PR is merged because the upstream automatic deployment runs on pushes to `main`.

Never put personal Telegram IDs, bot tokens, or webhook secrets in the source file, GitHub Release notes, or a public repository.

## 4. Configure the scheduled trigger

The Worker uses its `scheduled()` handler for periodic maintenance and timed tasks.

In the Worker dashboard, open **Settings → Triggers → Cron Triggers**, add:

```text
* * * * *
```

This runs the scheduled handler once per minute. Save the trigger and redeploy if prompted.

## 5. Optional AI and media bindings

The `AI` and `MEDIA` bindings are only needed when the corresponding media-inspection features are enabled:

- `AI`: Cloudflare Workers AI binding.
- `MEDIA`: Cloudflare Media Transformations binding.

If these bindings are not configured, do not enable the image/video inspection feature that depends on them. They are not substitutes for the required D1 binding.

## 6. Telegram webhook

After the Worker is deployed and its required variables and D1 binding are set, register the endpoint with Telegram:

- Webhook URL: `https://<YOUR-WORKER-HOST>/webhook`
- Telegram `secret_token`: the exact value stored in the Worker's `WEBHOOK_SECRET` secret.

Use Telegram's Bot API `setWebhook` method to register this URL and secret. Keep the bot token private. The Worker accepts POST updates at `/webhook` and checks Telegram's `X-Telegram-Bot-Api-Secret-Token` header. A GET request to `/` returns a simple health response.

## 7. Durable Objects and the Arena real-time feature

**Important limitation of the one-file dashboard flow:** the application exports the `ArenaRoom` Durable Object class and its live Arena WebSocket endpoints require the `ARENA_ROOMS` namespace binding. A JavaScript bundle does not carry Durable Object migration metadata.

The source deployment configuration provisions the SQLite-backed class through the `v1` migration (`new_sqlite_classes = ["ArenaRoom"]`) and binds it as `ARENA_ROOMS`. Cloudflare's Durable Object documentation states that a class exported by code is not provisioned merely because the class appears in the JavaScript; it must also be declared through the Worker's Durable Object exports/migration configuration.

Therefore, do not assume the Hello World → Edit code paste alone provisions Arena. If the `ARENA_ROOMS` namespace has not already been provisioned and bound to this Worker, the live Arena endpoint will report that the real-time service is not configured. The rest of the bot can run with D1 and the other required settings, but Arena real-time rooms remain unavailable until the SQLite Durable Object migration and binding are provisioned.

This is a Cloudflare configuration limitation, not a missing file in the release bundle. Do not create a dummy binding or point it at another Worker's namespace.

## Compatibility and operational notes

- The source project uses compatibility date `2026-12-01`. Keep the dashboard Worker's compatibility date aligned with this value.
- The D1 binding name must be `DB`.
- The Cron expression is `* * * * *`.
- A fresh installation must use its own D1 database and Telegram bot credentials.
- `schema.sql` is a bootstrap snapshot; feature-specific tables may also be created by runtime setup helpers.
- The release workflow builds and attaches assets only. It never authenticates to Cloudflare and never deploys a Worker.
- A GitHub tag by itself is not a published GitHub Release. Publish the GitHub Release for the tag to trigger the asset builder.

## Official Cloudflare references

- [Create a Worker from the dashboard](https://developers.cloudflare.com/workers/get-started/dashboard/)
- [D1 quick start and dashboard binding](https://developers.cloudflare.com/d1/get-started/)
- [Workers bundling](https://developers.cloudflare.com/workers/wrangler/bundling/)
- [Wrangler deploy dry-run and outdir](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
- [Durable Object class exports and migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)
