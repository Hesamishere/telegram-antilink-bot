# Deployment Guide

## Cloudflare Worker

The README deploy button intentionally opens Cloudflare's deployment flow for the upstream project `Hesamishere/telegram-antilink-bot`. Review the upstream source and its deployment settings before authorizing deployment. It does not create every external resource or configure Telegram automatically.

Before the first production deployment:

1. Create a Cloudflare account and authorize the deployment flow.
2. Create a **new D1 database in your own Cloudflare account**:
   `npx wrangler d1 create antilink-manager-db`
3. Copy the generated database ID into the `database_id` field in `wrangler.toml`. Never reuse a database ID copied from another deployment.
4. Apply the bootstrap schema:
   `npx wrangler d1 execute antilink-manager-db --remote --file=./schema.sql`
5. Configure the Worker secrets: `BOT_TOKEN`, `BOT_ID`, and `WEBHOOK_SECRET`.
6. Configure `SUPERUSER_IDS` with your own Telegram numeric user ID(s). An unset or empty value grants no global Sudo access; never rely on an inherited maintainer ID.
7. Set `DOWNLOADER_API_URL` and `DOWNLOADER_API_KEY` only when the optional downloader service is deployed.
8. Deploy the Worker, then register its `/webhook` endpoint with Telegram using the same webhook secret.

The GitHub Actions deployment workflow is manual-only and requires an explicit `yes` confirmation plus the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. A successful CI run is not proof that Telegram webhook registration or external services are configured.

## Optional Docker downloader

The current downloader is a separate FastAPI + yt-dlp service in `downloader/`. Its current implementation accepts TikTok URLs only and enforces a 45 MB limit. It is not yet a general-purpose media service or an MTProto uploader.

For a Docker host, configure `DOWNLOAD_API_KEY` and run the compose service from `downloader/`. The compose file binds port 8000 to localhost for a local reverse-proxy setup. The Dockerfile now honors Railway's injected `PORT`, exposes `/health`, and stores temporary media under a bounded temporary directory. This makes it suitable for a Railway Docker service, subject to a real deployment smoke test and the platform's current resource limits.

## Railway deployment

Railway can host the downloader as a separate Docker service using `downloader/Dockerfile`. The container listens on the injected `PORT` (default 8000), includes a `/health` Docker health check, and stores temporary downloads in `/tmp/antilink`. Set `DOWNLOAD_API_KEY` and `MAX_FILE_MB=45` in Railway variables. Configure the resulting public HTTPS service URL and API key as Worker secrets. A production deployment still needs a real Railway smoke test and monitoring of its disk, memory, bandwidth, and execution limits.

Railway hosting, outbound bandwidth, storage, and usage may incur charges. Do not assume a permanently free or unlimited deployment.

## Upload-size expectations

The Worker, Telegram Bot API, MTProto account, container memory/disk, and hosting provider each have independent limits. MTProto is not a universal limit bypass. A dedicated MTProto client generally uploads as its authenticated Telegram user account, so the resulting message identity and permissions differ from a Bot API bot.

If preserving the bot's identity is mandatory, evaluate Telegram's official local Bot API server as a separate option before choosing an MTProto user-account uploader.


## Database bootstrap notes

`schema.sql` is a bootstrap snapshot, not a complete migration ledger for every optional feature table. The Worker creates feature-specific tables through its `ensure*Tables()` helpers at runtime. Apply the bootstrap SQL first, deploy the Worker, then inspect the first startup/update logs and exercise each enabled feature against a fresh D1 database. Keep schema changes backward-compatible and add explicit migrations when a table or column change cannot be handled by the runtime helpers.

## CI and deployment separation

`.github/workflows/ci.yml` runs regression tests, JavaScript syntax checks, Python downloader tests, Docker build validation, and SQLite schema parsing without deploying. Cloudflare deployment is manual through the `Deploy to Cloudflare` workflow and requires the repository's Cloudflare secrets. A push or merge to `main` must never trigger a production deployment automatically.
