# AGENTS.md

Project-specific instructions for coding agents and human contributors. Read this file before changing code, deployment configuration, or documentation. The execution plan lives in [docs/AGENT-ROADMAP.md](docs/AGENT-ROADMAP.md); media-specific contracts live in [docs/MEDIA-PIPELINE.md](docs/MEDIA-PIPELINE.md).

## 1. Non-negotiable project goals

- Preserve the current bot's user-visible behavior, Telegram command names, callback data, permissions, and Cloudflare production resources unless a task explicitly approves a change.
- Keep the existing Cloudflare Deploy button working and pointed at the upstream repository.
- Keep production deployment automatic on pushes to main. Do not turn it into manual-only deployment. Keep CI independent from production deployment.
- Never replace, reset, rename, or silently migrate the existing production D1 database or its binding.
- Keep media downloading, transcoding, and large-file transfer outside the Cloudflare Worker.
- Prefer small, reviewable, reversible changes over broad rewrites.

## 2. Current architecture and known debt

The current repository has a Cloudflare Worker entry point at src/index.js, separate feature modules beside it, and a FastAPI + yt-dlp service under downloader/.

Important baseline observations (2026-12-20):

- src/index.js is approximately 4,719 lines and 446 KB in the Git tree. It currently combines many unrelated responsibilities, including command handling, group moderation, admin panels, database helpers, media orchestration, and update processing.
- Existing feature modules include emoji.js, wheel.js, emojipanel.js, dice.js, arena.js, events.js, slot.js, arena-room.js, and sumdice.js. Extend or reorganize these deliberately; do not duplicate their responsibilities.
- downloader/app.py currently accepts TikTok URLs only, runs yt-dlp, and enforces a 45 MB output ceiling. Do not describe Instagram, YouTube, or other providers as currently supported until their implementation and CI tests exist.
- downloader/Dockerfile already provides a container image for the downloader. This does not mean the Cloudflare Worker entry point can run unchanged as a generic Railway container.

Treat the large entry point as known technical debt. Do not add new feature logic to it merely because it is convenient.

## 3. Modular design rules

### Target responsibilities

Keep src/index.js as a thin composition root: Cloudflare entry points, request routing, environment wiring, lifecycle handling, and delegation to feature handlers. Move business rules and feature-specific implementation out of it.

Use cohesive modules with explicit boundaries. A gradual target layout may look like this (create directories only when a real extraction needs them):

    src/
      index.js                 # Worker entry points and composition only
      core/                    # shared config, errors, logging, small primitives
      telegram/                # Bot API client, transport, message formatting
      repositories/            # D1 queries and persistence boundaries
      features/
        moderation/             # anti-link, anti-spam, warnings, group policy
        admin/                  # owner/sudo and bot-admin operations
        settings/               # group settings and panel workflows
        welcome/                # join/leave and welcome behavior
        autoresponse/           # trigger and response behavior
        games/                  # dice, slots, events, wheel, arena orchestration
        media/                  # URL intake, jobs, progress and delivery selection
      services/                 # provider-neutral service integrations
    downloader/                 # independent Python/yt-dlp HTTP service
    mtproto/                    # optional future Telegram user-account uploader

This is a destination, not a requirement to move every current file immediately. Preserve working modules where they are until a focused change justifies moving them.

### File-size and responsibility budget

- For new modules, aim for roughly 150–350 lines and keep each file focused on one responsibility.
- Treat 400 lines or approximately 35 KB as a review threshold: split a file when it contains multiple independent responsibilities, or explain in the PR why those responsibilities must remain together.
- Avoid new files above 500 lines or 50 KB unless there is a specific, documented reason.
- Do not split code into dozens of tiny wrappers just to satisfy a line count. A module should own a meaningful behavior and have a clear interface.
- Keep src/index.js trending downward with each extraction. The long-term goal is an entry point of a few hundred lines at most, not another all-in-one module under a different name.
- Keep documentation focused too. Put detailed media contracts in docs/MEDIA-PIPELINE.md; do not turn this file into an unmaintainable encyclopedia.

### Safe extraction process

1. Read the relevant code, imports, call sites, D1 queries, callbacks, and tests before moving anything.
2. Identify one cohesive slice and write down its inputs, outputs, side effects, and owner.
3. Extract that slice without changing behavior. Prefer explicit dependency injection for env, D1, Telegram transport, logging, and external services.
4. Avoid hidden mutable module state, import-time environment reads, and circular dependencies.
5. Keep callback payloads, command parsing, Telegram permissions, D1 table/column names, and response semantics compatible.
6. Add focused regression tests for the extracted behavior and failure paths.
7. Update imports and exports in one integration commit, then run the full relevant CI.
8. Extract the next slice only after the previous slice is green.

Never attempt a one-shot rewrite of the 4,700-line entry point. Do not let multiple agents edit src/index.js at the same time. Assign one integration owner to handle its final wiring.

## 4. yt-dlp and media-provider expansion

The current product supports TikTok only. Future work should turn the downloader into a provider-neutral yt-dlp service, with staged support for YouTube, Instagram, and other extractors listed by the upstream yt-dlp project.

- Treat yt-dlp's supported-sites list as a changing capability reference, not a promise. Extractors may be broken, require authentication/cookies, change format behavior, or stop working when a website changes.
- Before enabling a provider, test its current extractor, metadata-only mode, supported formats, private/login-required behavior, playlist behavior, and error mapping in CI or a controlled test fixture.
- Add metadata and format discovery before broad downloads. Keep single-item downloads as the default; playlists must be explicit and capped.
- Keep provider support behind a stable job API. Do not scatter provider-specific hostname checks and response handling throughout the Worker.
- Enforce URL/network safety, provider policy, authentication, rate limits, job concurrency, duration, output-size, timeout, temporary-storage, and cleanup limits server-side. Do not expose an unrestricted public URL-fetch proxy or internal network access.
- Use FFmpeg only for documented merge/conversion needs. Keep large files out of Worker memory and D1.
- Respect source-site access controls, applicable terms, copyright, and user permissions. Do not attempt to bypass DRM, paywalls, or private access controls.

Official capability reference: [yt-dlp supported sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md). The list itself warns that support is not guaranteed and may break as sites change.

## 5. Cloudflare Free plan, privacy, and user warnings

Cloudflare Free is useful for prototypes and low-volume/private deployments; do not market a single shared public bot on the Free plan as suitable for unrestricted public use.

At the time this guide was written (2026-12-20), the published Workers Free limits include 100,000 requests per day across the account's Worker scripts, 10 ms CPU time per invocation, 128 MB memory, 50 subrequests per invocation, and up to 5 Cron Triggers per account. D1 Free includes 5 million rows read per day, 100,000 rows written per day, 5 GB total included storage, and up to 10 databases. Limits and pricing can change; verify the official pages before every release:

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [D1 limits and FAQ](https://developers.cloudflare.com/d1/platform/limits/)

Important distinctions:

- These quotas are account/plan scoped where the provider defines them as account-wide. Creating several Workers in the same Cloudflare account does not multiply the account's daily request or D1 included quotas.
- A separate Worker and D1 database per group (or per small set of trusted groups) improves data/configuration isolation and reduces cross-group exposure.
- When independent quota ownership is required, each group or operator should use an account they legitimately control. Do not recommend creating extra accounts merely to evade provider limits or terms.
- For a high-traffic public bot, recommend evaluating the paid Cloudflare plan or a self-hosted architecture instead of promising the Free plan will cope.

Make this warning visible to users before they deploy and in the README/onboarding UI: the Free plan is not recommended for a large public multi-group bot. Recommend one deployment per group, or per small trusted group, with its own bot configuration and D1 database. Explain that separate deployments in the same account still share account-level quotas. Give users a path to paid hosting or self-hosting when their traffic grows.

Privacy is a first-class reason for per-group deployments: use separate bot credentials and separate D1 data stores, minimize retained message data, define retention/cleanup, and never log message bodies, tokens, phone numbers, or user session material unnecessarily.

## 6. Docker, Railway, and self-hosting roadmap

- Keep the existing Cloudflare Workers deployment as a supported path and keep its automatic push-to-main workflow.
- The downloader already has downloader/Dockerfile; future work should provide a tested Railway deployment recipe for that service first (custom Dockerfile path or service root, injected PORT, /health, bounded temporary disk, environment variables, and private networking).
- Do not claim that src/index.js can run unchanged on Railway. It depends on Cloudflare-specific runtime features such as Workers request handlers, D1 bindings, Durable Objects, Cron Triggers, and other bindings. A full self-hosted bot needs explicit platform adapters for persistence, scheduling, realtime state, AI/media bindings, and webhook serving.
- Keep the downloader and optional Telegram upload service as separate Docker services. Use private service-to-service networking; keep large media on disk/streaming pipes rather than in Worker RAM.
- Document resource, volume, bandwidth, request-timeout, and cost assumptions. Railway is not inherently free or unlimited. Use persistent volumes only for state that must survive restarts; use bounded temporary storage for media and always clean it up.
- Add Docker build and real deployment smoke tests before describing Railway as production-ready.

Reference: [Railway Dockerfile deployments](https://docs.railway.com/builds/dockerfiles), [Railway health checks](https://docs.railway.com/deployments/healthchecks), and [Railway volumes](https://docs.railway.com/volumes/reference).

## 7. Telegram large-file delivery options

The normal hosted Bot API currently documents 50 MB as the per-file upload limit and 20 MB for getFile downloads. The official self-hosted Local Bot API Server documents up to 2,000 MB uploads and unlimited downloads. Verify these numbers again before release:

- [Bot API file handling](https://core.telegram.org/bots/api)
- [Local Bot API features and limits](https://core.telegram.org/bots/features)

Evaluate delivery options in this order:

1. **Existing hosted Bot API:** simplest and preserves bot identity; keep current limits and return a clear user-facing size error.
2. **Official Local Bot API Server:** preferred first experiment when larger bot-identity uploads are required. It needs a separately operated service and TLS termination for remote HTTPS access. Follow Telegram's migration/logout requirements before switching an existing bot to a local server.
3. **Optional MTProto uploader:** use a dedicated Telegram user account and a separate service, such as a Telethon-based container. Messages are sent as that user, not as the bot. Require explicit operator configuration and user-facing disclosure; never silently switch identities or reuse a personal account session.

MTProto upload limits depend on current Telegram configuration, account eligibility, and server-side constraints. Do not hard-code or advertise an assumed unlimited size. Handle flood waits, account restrictions, destination permissions, chunking, resumability, and session security. Keep API IDs, hashes, phone numbers, and session strings in a proper secret store, never in the repository or logs.

## 8. CI, release, and security rules

- Use Node.js 24 for Node workflows and keep GitHub Actions checks additive.
- Run tests, syntax checks, Python tests, Docker builds, and schema validation through GitHub Actions. Do not use a contributor's personal machine as a test target.
- Keep production deploy credentials only in the upstream repository's GitHub Secrets. Never make fork CI deploy to the upstream production Worker or D1 database.
- Keep the production D1 ID/binding unchanged unless the maintainer explicitly approves a migration.
- Never commit bot tokens, Cloudflare tokens, API hashes, session strings, .env files, downloaded media, or real user credentials.
- Do not claim a provider, Docker image, or deployment path is production-ready until its CI and deployment smoke tests pass.
- Every PR should state scope, files/modules changed, behavior preserved, tests run, deployment impact, data/privacy impact, and known limitations.
- Keep the maintainer's automatic main deployment and the Deploy-to-Cloudflare button operational in all changes.
