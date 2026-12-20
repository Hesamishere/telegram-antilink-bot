# Media Pipeline

This document describes the current implementation and the intended media architecture. Planned capabilities below are not current features unless explicitly marked as implemented.

## Current implementation

The current flow is:

    Telegram update
      -> Cloudflare Worker
      -> authenticated HTTP request to downloader
      -> FastAPI + yt-dlp + FFmpeg
      -> video response
      -> hosted Telegram Bot API sendVideo

The downloader is in downloader/ and currently:

- accepts TikTok URLs only;
- validates TikTok hostnames only;
- downloads one video using a fixed best-video format preference;
- enforces a 45 MB maximum output size;
- returns the file in the HTTP response and removes the temporary directory afterward;
- uses a Bearer API key;
- exposes /health.

The Worker currently buffers the downloader response into an ArrayBuffer before sending it to Telegram. This is a known memory and size bottleneck. Do not increase the 45 MB ceiling or move media processing into the Worker as a workaround. A future implementation should use a streaming/job-based delivery path.

The existing downloader/Dockerfile packages the downloader only. It is not a Docker runtime for the Cloudflare Worker.

## Target service boundary

Use separate responsibilities:

    Telegram update
      -> Cloudflare Worker (auth, permission check, command UX, job orchestration)
      -> private downloader API (metadata, yt-dlp, FFmpeg, temporary storage)
      -> delivery adapter (hosted Bot API / Local Bot API / optional MTProto)
      -> Telegram destination

The Worker must remain a small orchestration layer. The media service owns provider extraction and file processing. Delivery adapters own Telegram transport details and must make the sending identity explicit.

Suggested API resources:

- POST /v1/jobs: create a job from a URL and explicit options.
- GET /v1/jobs/{id}: read status, progress, and metadata.
- POST /v1/jobs/{id}/cancel: request cancellation.
- GET /health: liveness/readiness information.

Use bounded job concurrency and expiry. Do not store large media in Worker memory or D1. Prefer a private service-to-service channel and short-lived job identifiers over public arbitrary upload endpoints.

## yt-dlp provider expansion

The current production path is TikTok-only. The target is a provider-neutral yt-dlp service, introduced incrementally.

Initial future provider targets:

1. YouTube.
2. Instagram.
3. Other websites supported by the installed yt-dlp version when tested and deliberately enabled.

The official [yt-dlp supported-sites list](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) is a changing extractor catalogue, not a guarantee. The upstream project explicitly notes that a listed extractor can stop working when a source site changes. Some providers or formats may require authentication/cookies, be region-restricted, or be unavailable. Never claim that every supported-site entry is guaranteed to work.

Recommended implementation order:

1. **Metadata-only lookup:** use yt-dlp without downloading to return title, uploader, duration, thumbnail, playlist status, available formats, and estimated size when available.
2. **Format selection:** support best available, format IDs, resolution ceilings, container preferences, and explicit audio-only extraction. Merge separate audio/video streams with FFmpeg only when necessary.
3. **Captions and subtitles:** list available subtitles and add an opt-in download/embed path where supported.
4. **Playlists and collections:** keep single-item mode as the default. Playlist mode must be explicit and capped by item count, total duration, aggregate output size, and concurrency.
5. **Progress and cancellation:** return stable job states, safe progress information, and cancellation that terminates child processes and removes partial files.
6. **Provider coverage:** add YouTube, Instagram, and additional providers behind the same job API after testing the installed extractor version.
7. **Resilience:** classify provider errors, use bounded retries for transient network failures, pin or observe dependency updates, and keep extractor changes visible in CI.

Do not turn this service into an unrestricted public URL downloader. Before supporting general providers:

- accept only explicitly supported URL schemes;
- reject URL credentials and unexpected ports;
- resolve DNS and block loopback, private, link-local, multicast, reserved, and IPv4-mapped IPv6 destinations;
- re-check redirects and DNS resolution to reduce DNS rebinding and redirect-to-private-host risks;
- block local metadata endpoints and internal service names;
- restrict protocols and egress where possible;
- enforce per-user/per-group quotas and request authentication;
- cap duration, output size, playlist entries, queue depth, concurrent jobs, retries, execution time, and temporary disk usage;
- clean temporary and partial output on success, error, timeout, and cancellation;
- return safe, classified errors instead of raw yt-dlp traces.

Respect source-site access controls, applicable terms, copyright, and user permissions. Do not bypass DRM, paywalls, login walls, or private access controls.

## Telegram delivery choices

The delivery adapter must report which identity sends the file. Do not silently switch between bot identity and user-account identity.

### Option A — Standard hosted Bot API (current default)

The hosted Bot API currently documents:

- uploads up to 50 MB per file;
- getFile downloads up to 20 MB.

It is the simplest option and preserves the bot's identity, permissions, and existing UX. Reject oversized files before attempting the send and show the actual configured limit to the user.

Reference: [Telegram Bot API file handling](https://core.telegram.org/bots/api) and [Bots FAQ](https://core.telegram.org/bots/faq).

### Option B — Official Local Bot API Server (preferred first large-file experiment)

Telegram documents the self-hosted Local Bot API Server with:

- uploads up to 2,000 MB;
- unlimited file downloads.

This keeps the bot identity and is the first option to investigate when larger bot-identity uploads are required. It is a separately operated service, not a Worker feature. It requires a reachable API endpoint and TLS termination for remote HTTPS access. Follow Telegram's documented logout/migration procedure before switching an existing bot from the hosted endpoint to a local server. Validate actual destination, hosting, storage, and network limits; the advertised Bot API limit does not mean every hosting plan can handle a 2 GB transfer.

Reference: [Telegram Local Bot API features](https://core.telegram.org/bots/features).

### Option C — Optional MTProto user-account uploader

A separate MTProto client (for example, a Telethon-based service) can upload through a Telegram user account. This has a critical product difference: the outgoing message appears from that user account, not from the bot.

Requirements:

- use a dedicated operator-controlled Telegram account, not an unattended personal account by default;
- require explicit opt-in and explain the sending identity to the operator and affected users;
- keep the MTProto service separate from the Worker and downloader;
- store API ID/hash and session material in a secret manager, never in the repository, database records, or logs;
- use chunked and resumable upload where the client library supports it;
- report progress and final message references;
- handle flood waits, account limitations, destination permissions, and network interruptions without aggressive retry loops;
- enforce per-account concurrency and quotas;
- never represent MTProto as an unlimited-upload bypass.

Telegram's MTProto file API uses chunked uploads and server configuration fields for the maximum number of parts. Actual maximum file size and upload throughput can depend on current Telegram configuration, account eligibility, and server-side restrictions. Do not hard-code a generic maximum based on an old client/library claim.

References: [Telegram file upload protocol](https://core.telegram.org/api/files), [upload.saveBigFilePart](https://core.telegram.org/method/upload.saveBigFilePart).

## Railway and Docker deployment path

The existing downloader Dockerfile is the starting point for Railway hosting of the media service. Future deployment work should include:

- Railway service root set to downloader/, or a documented custom Dockerfile path such as downloader/Dockerfile;
- support for Railway's injected PORT;
- readiness/health check at /health;
- DOWNLOAD_API_KEY and MAX_FILE_MB configured as service variables;
- private networking between Worker and downloader where possible;
- bounded temporary storage and cleanup;
- tested memory, disk, bandwidth, request timeout, concurrency, and cost assumptions;
- a successful deployment smoke test before calling the service production-ready.

Keep the downloader, Local Bot API Server, and optional MTProto uploader as separate services with separate resource limits and secrets. Use private networking where possible.

A full self-hosted bot is a separate project. The existing Worker entry point depends on Cloudflare-specific bindings and runtime behavior, including D1, Durable Objects, Cron Triggers, and other platform bindings. Do not simply copy src/index.js into a generic Node Docker image and claim it will work. First define platform interfaces for persistence, scheduling, realtime state, AI/media bindings, and webhook serving; then implement and test the alternate adapters. Preserve the current Cloudflare deployment path throughout.

Railway is not inherently free or unlimited. Review current [Dockerfile deployment](https://docs.railway.com/builds/dockerfiles), [health check](https://docs.railway.com/deployments/healthchecks), and [volume](https://docs.railway.com/volumes/reference) documentation. Use persistent volumes only for state that must survive restarts; treat media files as temporary and enforce cleanup.

## Capacity, privacy, and user messaging

Cloudflare Workers Free has account-level usage limits; D1 has separate daily read/write and storage limits. The published Workers Free limits on 2026-12-20 include 100,000 requests/day across Worker scripts in an account, 10 ms CPU per invocation, 128 MB memory, 50 subrequests per invocation, and up to 5 Cron Triggers per account. D1 Free includes 5 million rows read/day, 100,000 rows written/day, 5 GB total included storage, and up to 10 databases. Re-check the current [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before publishing the values.

Do not recommend a large public multi-group bot on one shared Free deployment. Before broad release, make a visible warning in the README and onboarding/help UI:

- Free is intended for prototyping and low-volume/private communities, not a promise of capacity for a public bot with many active groups.
- Recommend one deployment per group, or per small trusted group, with separate bot credentials and a separate D1 database for privacy and configuration isolation.
- Explain that multiple Workers and D1 databases in the same Cloudflare account still share account-level free quotas.
- Direct high-traffic operators to evaluate a paid plan or self-hosting.

Keep privacy boundaries explicit: minimize retained message data, configure retention/cleanup, isolate each tenant's D1 data, and avoid logging message text, files, tokens, phone numbers, or user sessions.

## Acceptance checks for future implementation

- Existing TikTok flow still works and remains within the configured size ceiling.
- Metadata-only requests do not create media files.
- YouTube, Instagram, and each additional provider have individual extractor tests before being enabled.
- Invalid, private, redirected-to-private, and unsupported URLs are rejected safely.
- File-size, duration, playlist, concurrency, queue, timeout, and disk limits are enforced server-side.
- Cancellation and failure always clean temporary files.
- Streaming delivery is bounded and does not buffer a full large file in the Worker.
- Bot API and MTProto delivery report which identity sent the message.
- Local Bot API and MTProto are independently deployable and have documented rollback paths.
- Railway deployment has a real smoke test before production claims.
- No Telegram token, API hash, phone number, session string, user message, or media payload appears in logs.
