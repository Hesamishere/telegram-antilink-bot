# Deployment Guide

## Cloudflare Worker

The README Deploy to Cloudflare button targets the upstream repository, `Hesamishere/telegram-antilink-bot`. Cloudflare creates a repository in the deployer's GitHub account, provisions the required Worker resources (including a D1 database), and starts a Workers Builds deployment.

The repository includes `.dev.vars.example` so the setup flow can request values that belong to the deployer:

- `BOT_TOKEN`: token for the deployer's Telegram bot.
- `BOT_ID`: numeric ID of that bot.
- `WEBHOOK_SECRET`: a newly generated secret for Telegram webhook validation.
- `SUPERUSER_IDS`: the deployer's own Telegram numeric user ID(s), comma-separated.

Never put real values in the repository. The setup flow stores these values for the newly created Worker. After deployment, register the Worker `/webhook` endpoint with Telegram using the same webhook secret.

### Existing production deployment migration

The current production D1 binding and database ID in `wrangler.toml` must remain unchanged. Do not replace the ID, create a replacement database, reset it, or run the bootstrap schema against the production database as part of this contribution.

The source preserves the exact default Sudo owner fallback that already existed in the upstream project. This keeps the current production owner authorized without a one-time Cloudflare dashboard change or a new GitHub Actions secret. A non-empty `SUPERUSER_IDS` value overrides that fallback for a separate deployment.

For new installations, the Deploy to Cloudflare setup flow reads `.dev.vars.example` and prompts for `SUPERUSER_IDS` alongside the installer's own bot token, bot ID, and webhook secret. The installer must replace the placeholder with their own Telegram numeric user ID(s); this explicit value takes precedence over the existing default owner fallback. Do not commit real bot tokens or webhook secrets.

`keep_vars = true` is enabled in `wrangler.toml` so Wrangler deployments preserve variables configured through the Cloudflare dashboard. Cloudflare Worker secrets are retained across deployments as well.

The existing GitHub Actions deployment remains automatic on pushes to `main`. It runs the Node regression tests and Worker syntax checks, then deploys with the repository's existing `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. The deployment job is scoped to the upstream repository so pushes to the MHDLabs fork cannot deploy against the upstream production D1 database. Once the PR is merged, the normal upstream push-to-main deployment runs without a manual trigger. No new GitHub secret or maintainer action is required for `SUPERUSER_IDS`.

### Manual setup outside the Deploy button

For a manually managed deployment, create or select a D1 database in your own Cloudflare account, put its ID in your own `wrangler.toml`, and apply the bootstrap schema:

```bash
npx wrangler d1 execute antilink-manager-db --remote --file=./schema.sql
```

Configure `BOT_TOKEN`, `BOT_ID`, and `WEBHOOK_SECRET` as Worker secrets and `SUPERUSER_IDS` as a Worker variable or secret. Set `DOWNLOADER_API_URL` and `DOWNLOADER_API_KEY` only when the optional downloader service is deployed.

## Optional Docker downloader

The current downloader is a separate FastAPI + yt-dlp service in `downloader/`. Its current implementation accepts TikTok URLs only and enforces a 45 MB limit. It is not yet a general-purpose media service or an MTProto uploader.

For a Docker host, configure `DOWNLOAD_API_KEY` and run the compose service from `downloader/`. The compose file binds port 8000 to localhost for a local reverse-proxy setup. The Dockerfile honors Railway's injected `PORT`, exposes `/health`, and stores temporary media under a bounded temporary directory. This makes it suitable for a Railway Docker service, subject to a real deployment smoke test and the platform's current resource limits.

## Railway deployment

Railway can host the downloader as a separate Docker service using `downloader/Dockerfile`. The container listens on the injected `PORT` (default 8000), includes a `/health` Docker health check, and stores temporary downloads in `/tmp/antilink`. Set `DOWNLOAD_API_KEY` and `MAX_FILE_MB=45` in Railway variables. Configure the resulting public HTTPS service URL and API key as Worker secrets. A production deployment still needs a real Railway smoke test and monitoring of its disk, memory, bandwidth, and execution limits.

Railway hosting, outbound bandwidth, storage, and usage may incur charges. Do not assume a permanently free or unlimited deployment.

## Upload-size expectations

The Worker, Telegram Bot API, MTProto account, container memory/disk, and hosting provider each have independent limits. MTProto is not a universal limit bypass. A dedicated MTProto client generally uploads as its authenticated Telegram user account, so the resulting message identity and permissions differ from a Bot API bot.

If preserving the bot's identity is mandatory, evaluate Telegram's official local Bot API server as a separate option before choosing an MTProto user-account uploader.

## Database bootstrap notes

`schema.sql` is a bootstrap snapshot, not a complete migration ledger for every optional feature table. The Worker creates feature-specific tables through its `ensure*Tables()` helpers at runtime. Apply the bootstrap SQL first for a fresh database, then inspect startup logs and exercise each enabled feature. Keep schema changes backward-compatible and add explicit migrations when a table or column change cannot be handled by the runtime helpers.

## CI and deployment separation

`.github/workflows/ci.yml` runs regression tests, JavaScript syntax checks, Python downloader tests, Docker build validation, and SQLite schema parsing without deploying. `.github/workflows/deploy.yml` preserves the existing production behavior: pushes to `main` trigger Node tests and Worker syntax checks, followed by automatic Cloudflare deployment. The workflow can also be started manually with `workflow_dispatch`.
