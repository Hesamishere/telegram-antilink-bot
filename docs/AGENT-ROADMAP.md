# Agent Work Roadmap

This is a forward-looking execution plan for contributors and coding agents. It records intended work; it does not claim that planned features or deployment targets already exist. Follow the project-wide rules in [AGENTS.md](../AGENTS.md) before touching code.

## Baseline and current technical debt

Observed on 2026-12-20:

- The Cloudflare Worker currently enters through src/index.js. This file is approximately 4,719 lines and 446 KB in the Git tree, and contains command dispatch, moderation, admin panels, D1 helpers, media handling, and update processing.
- There are already separate feature modules for emoji, wheel, emoji panels, dice, arena, events, slots, and related game behavior. Preserve and reuse them rather than rebuilding the same capabilities.
- The independent downloader service is under downloader/. Its current FastAPI endpoint accepts TikTok URLs only, invokes yt-dlp, and enforces a 45 MB limit.
- downloader/Dockerfile exists, but it packages only the downloader service. The Cloudflare Worker itself is not a generic Node HTTP application and cannot be assumed to run unchanged on Railway.

The immediate priority is a safe modularization plan and clear deployment/usage expectations, not a one-shot rewrite.

## Guiding rules

- Inventory current behavior, imports, D1 queries, callback payloads, and tests before implementation.
- Extract one cohesive feature at a time; keep current commands, callback data, permission rules, and database behavior compatible.
- Keep the Worker as a lightweight webhook/orchestration layer. Run yt-dlp, FFmpeg, and large-file transfer in separate services.
- Aim for new modules of 150–350 lines. Review files around 400 lines or 35 KB for further decomposition; avoid new files above 500 lines or 50 KB without a specific documented reason.
- Keep src/index.js as a thin composition root and reduce it incrementally. Never replace the 4,700-line file in one large refactor.
- Use explicit dependency injection and avoid circular imports and hidden mutable module state.
- Run validation through GitHub Actions. Node.js projects use Node 24.
- Do not change the automatic main-branch deployment, production D1 binding, or Cloudflare Deploy button as a side effect of refactoring.

## Target module boundaries

Create folders only as features are extracted; do not perform a mass file move just to match a diagram.

    src/
      index.js
      core/              # shared config, errors, logging, runtime helpers
      telegram/          # Bot API transport and message formatting
      repositories/      # D1 persistence/query boundaries
      features/
        moderation/
        admin/
        settings/
        welcome/
        autoresponse/
        games/
        media/
      services/           # external service adapters
    downloader/          # FastAPI + yt-dlp service
    mtproto/              # optional, separate Telegram user-account upload service

The Worker entry point should ultimately contain only Cloudflare event handlers, route selection, dependency construction, and delegation. Feature modules should own their business rules. D1 access should move behind small repositories where that reduces coupling and makes tests practical. Avoid creating a generic framework before there is a concrete second implementation.

## Phase 0 — Baseline and contracts

- Record current commands, callback_data formats, permission checks, D1 tables, cron behavior, and existing tests.
- Trace the current media path from Telegram update to downloader request to Telegram sendVideo.
- Define stable request/response contracts between Worker, downloader, and delivery adapters.
- Capture the current GitHub Actions test baseline.
- Mark behavior as implemented, tested, untested, or planned; do not infer working behavior from documentation alone.

## Phase 1 — Modularize the Worker incrementally

Suggested extraction order (adjust after dependency inspection):

1. Shared Telegram API transport, message helpers, error mapping, and retry policy.
2. D1 repositories and group-settings persistence.
3. Command normalization, parsing, and dispatch.
4. Moderation features: anti-link, warnings, anti-spam, and group policy.
5. Admin/Sudo operations and admin-panel workflows.
6. Welcome, membership, and auto-response workflows.
7. Media URL intake, downloader job orchestration, and delivery selection.
8. Update processing, scheduled tasks, and top-level Worker composition.

For each slice: add or strengthen tests, extract with no behavior change, update imports once, run CI, and only then continue. Do not mix a large refactor with unrelated feature additions. Keep the final integration owner responsible for src/index.js.

## Phase 2 — Generalize the yt-dlp service

The current downloader is TikTok-only. Expand it behind a provider-neutral job API:

- Add metadata-only extraction before media download: title, uploader, duration, thumbnail, playlist status, formats, and estimated size when available.
- Add format selection, resolution caps, audio-only downloads, FFmpeg merge/conversion, captions, and explicit opt-in playlists with strict item limits.
- Add YouTube and Instagram as early provider targets, then enable other sites supported by the installed yt-dlp release.
- Treat yt-dlp's supported-sites list as a changing capability reference. Some extractors may be broken, require login/cookies, or stop working when source sites change. Test each provider and do not promise every listed site works.
- Keep provider-specific behavior inside downloader adapters; keep the Worker independent of individual websites.
- Add bounded queues, concurrency limits, timeouts, file-size/duration caps, disk quotas, cancellation, progress reporting, retries for transient errors, and guaranteed cleanup.
- Apply URL validation, redirect/DNS revalidation, private-network blocking, and egress controls before accepting more general URLs. Do not expose an unrestricted URL-fetch proxy.
- Respect source-site access controls, copyright, and user permissions. Do not bypass DRM, paywalls, login walls, or private access controls.

Reference: [yt-dlp supported sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md).

## Phase 3 — Telegram file delivery

The standard hosted Bot API currently documents 50 MB uploads and 20 MB file downloads. The official self-hosted Local Bot API Server documents uploads up to 2,000 MB and unlimited downloads. Verify the limits again before implementation and release.

Preferred investigation order:

1. Keep the standard Bot API as the default. Reject oversized files early and explain the actual configured limit to users.
2. Prototype the official Local Bot API Server as a separate service when larger uploads must still appear as the bot. Include TLS termination, migration/logout requirements, operational monitoring, and a documented rollback path.
3. Evaluate an optional MTProto uploader only as a separate adapter and service. It uses a Telegram user account and sends as that user, not as the bot. Require explicit configuration and user-facing disclosure; use a dedicated account, secret-managed sessions, chunking, resumability, and flood-wait handling.

Do not claim MTProto or Local Bot API uploads are unlimited in all circumstances. Limits depend on Telegram's current server configuration, account eligibility, destination permissions, and transport implementation.

References: [Bot API](https://core.telegram.org/bots/api), [Local Bot API](https://core.telegram.org/bots/features), and [Telegram file upload protocol](https://core.telegram.org/api/files).

## Phase 4 — Railway and Docker deployment path

- Keep the existing Cloudflare Workers path supported, including automatic deployment on pushes to upstream main.
- The first Railway deliverable should be a tested deployment recipe for the existing downloader Dockerfile: set the downloader folder as the service root or configure Railway's Dockerfile path, use the injected PORT, configure /health, provide DOWNLOAD_API_KEY and MAX_FILE_MB, and use bounded temporary storage.
- Add private service-to-service networking between the Worker and downloader where deployment topology supports it. Do not expose the downloader without authentication and URL safety controls.
- A full self-hosted bot is a separate, larger project. The current Worker depends on Cloudflare D1, Durable Objects, Cron Triggers, and other bindings. First define platform interfaces for persistence, scheduling, realtime state, AI/media bindings, and webhook serving; then implement and test alternate adapters for a Docker host.
- Keep downloader, optional Local Bot API, and optional MTProto uploader as separate services with explicit health checks and resource limits.
- Document disk, memory, bandwidth, request timeouts, concurrency, persistent-volume requirements, and likely costs. Railway is not inherently free or unlimited.
- Do not call Railway production-ready until a real deployment smoke test passes.

References: [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles), [health checks](https://docs.railway.com/deployments/healthchecks), and [volumes](https://docs.railway.com/volumes/reference).

## Phase 5 — Cloudflare plan limits, privacy, and user guidance

As published on 2026-12-20, Cloudflare Workers Free includes:

- 100,000 requests per day across Worker scripts in the account.
- 10 ms CPU time per invocation and 128 MB memory.
- 50 subrequests per invocation.
- Up to 5 Cron Triggers per account.
- Up to 100 Workers per account.

D1 Free includes 5 million rows read per day, 100,000 rows written per day, 5 GB of total included storage, and up to 10 databases. Limits and pricing may change; verify official pages before publishing numbers:

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [D1 limits and FAQ](https://developers.cloudflare.com/d1/platform/limits/)

Important: multiple Workers or databases in the same account do not multiply account-level included quotas. Separate deployments and D1 databases improve tenant privacy and configuration isolation, but account-level usage remains shared. Do not tell users to create extra accounts merely to evade limits or provider terms.

User-facing guidance required before broad public release:

- Clearly warn that the Cloudflare Free plan is appropriate for experiments and low-volume/private communities, not a promise of capacity for a large public multi-group bot.
- Recommend one bot deployment per group, or per small trusted group, with separate bot credentials and a separate D1 database for privacy and independent configuration.
- Explain that those deployments still share account-level free quotas when hosted under the same Cloudflare account.
- For large public usage, direct operators to evaluate a paid Cloudflare plan or a properly sized self-hosted deployment.
- Keep message retention, access control, and privacy boundaries explicit. Never imply that separate database instances eliminate all provider/account-level sharing.

## Phase 6 — Operations and observability

- Provide per-provider error categories, job states, queue depth, execution duration, output size, and cleanup outcomes without logging media or personal message content.
- Add configurable per-user/per-group quotas and abuse throttling.
- Make user-facing errors actionable and honest about plan, provider, size, and account restrictions.
- Track dependency updates for yt-dlp and FFmpeg; test extractor regressions before release.
- Add backup/restore and migration procedures before changing production D1 structure.

## Agent ownership boundaries

| Role | Ownership | Notes |
| --- | --- | --- |
| Integrator | src/index.js wiring, contracts, final review | One owner at a time |
| Worker feature agent | One bounded feature module | Must not concurrently edit the entry point |
| D1 agent | repositories, schema, migrations | No production migration without approval |
| Media agent | downloader/ and media contracts | yt-dlp, FFmpeg, resource limits |
| Telegram transport agent | telegram delivery adapters | Bot API first, Local API/MTProto separately |
| Deployment agent | Docker, Railway, CI, deployment docs | Never remove automatic upstream deploy |

## Definition of done

A task is complete only when:

- The module boundary and public interface are documented.
- Existing command, permission, callback, and database behavior is preserved or intentionally versioned.
- Focused tests and relevant regression tests pass in GitHub Actions.
- Docker build and real deployment smoke tests pass before claiming a container path is production-ready.
- Failure paths enforce time, size, concurrency, and cleanup limits.
- Logs do not expose secrets, media, phone numbers, or Telegram session material.
- User-facing documentation accurately distinguishes current features from roadmap items.
- The PR states tests, deployment impact, privacy impact, and remaining limitations.
