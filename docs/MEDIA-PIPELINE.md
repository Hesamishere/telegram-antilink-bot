# Media Pipeline Proposal

## Current implementation

The existing `downloader/` service is a FastAPI application using yt-dlp and FFmpeg. It currently:
- accepts a single TikTok URL per request;
- validates TikTok hostnames only;
- downloads one video using a fixed best-video format preference;
- enforces a 45 MB maximum file size;
- returns the file in the HTTP response and removes the temporary directory afterward;
- uses a Bearer API key.

This is a useful starting point, not yet a general media platform. Keep current behavior working while extending it incrementally.

## Proposed service boundary

`Telegram update → Cloudflare Worker → downloader API → yt-dlp / FFmpeg → delivery adapter → Telegram`

The Worker should validate the user/chat permissions, create a job, and present status to the user. The media service should resolve metadata, download/convert media, enforce resource limits, and return a job result. Telegram delivery should be a separate adapter so Bot API and MTProto can be evaluated independently.

Suggested API resources:
- `POST /v1/jobs`: create a job from a URL and explicit options;
- `GET /v1/jobs/{id}`: read status and metadata;
- `POST /v1/jobs/{id}/cancel`: request cancellation;
- `GET /health`: liveness/readiness information.

Use bounded job concurrency and expiry. Do not keep large media in Worker memory or D1.

## yt-dlp capability roadmap

1. **Metadata first:** use `extract_info(download=False)` to return title, uploader, duration, thumbnail, available formats, estimated size, and playlist status without downloading.
2. **Format selection:** support best available, video-only/audio merge, resolution caps, container preferences, and explicit format IDs. Use FFmpeg only when a merge or conversion is required.
3. **Audio and captions:** add audio-only extraction, supported audio conversion, subtitle listing/download, and embedded subtitles where supported.
4. **Playlists and collections:** support opt-in playlist mode with strict item-count, total-size, and duration caps. Default to single-item downloads.
5. **Progress and cancellation:** expose job states and progress safely; terminate child processes and clean partial files on cancellation or timeout.
6. **Resilience:** classify extractor errors, retry transient network failures with bounded backoff, and make yt-dlp updates controlled and observable.
7. **Provider coverage:** broaden supported URLs only after URL validation and abuse controls are designed. Never assume every site or format works permanently.

## Resource and URL safety

A general-purpose URL downloader creates SSRF and resource-exhaustion risks. Before accepting arbitrary URLs:
- allow only HTTP/HTTPS and reject credentials in URLs;
- resolve hostnames and block loopback, private, link-local, multicast, and reserved IP ranges, including IPv4-mapped IPv6;
- re-check redirects and DNS resolution to reduce rebinding risks;
- block local metadata endpoints and internal service names;
- cap duration, output size, playlist entries, concurrent jobs, retries, and execution time;
- use isolated temporary directories and guaranteed cleanup;
- avoid returning raw extractor traces to end users.

Prefer a maintained yt-dlp extractor model over a hand-maintained list of every supported website, but retain network-level egress controls.

## Telegram delivery options

### Option A — Bot API delivery
Keeps the existing bot identity and permissions. Evaluate Telegram's official local Bot API server if larger uploads or downloads are required. This is the first option to investigate when messages must appear as the bot.

### Option B — MTProto user-account uploader
A separate service can use a dedicated Telegram user account via an MTProto client such as Telethon. It must have its own authenticated session, account-level configuration, and access to the destination chat. Messages are sent as that user, not as the bot. Do not reuse a personal account session or expose session strings.

The MTProto service should:
- run as a separate Docker service;
- accept authenticated job IDs or short-lived signed requests, not arbitrary public upload commands;
- fetch or receive completed media from the downloader through a private service-to-service channel;
- stream/chunk uploads where supported instead of loading the whole file into RAM;
- report Telegram upload progress and final message references;
- enforce per-job and per-account concurrency;
- store session material only in the host's secret manager;
- handle flood waits and account restrictions without aggressive retry loops.

MTProto does not guarantee unlimited uploads. Telegram account limits, destination permissions, hosting bandwidth, disk, and provider limits still apply. The identity change from bot to user must be explicit in the product behavior.

## Railway hosting notes

The downloader and MTProto uploader should be separate Railway services built from their own Dockerfiles. The HTTP service now listens on Railway's injected `PORT` (default 8000), exposes `/health`, and uses `/tmp/antilink` for temporary media. Internal service communication should use private networking where available. Validate actual Railway disk, memory, bandwidth, and request timeouts before advertising production limits. Persistent volumes should be used only for state that truly needs persistence; temporary media should be deleted after delivery.

Railway is a hosting option, not a guarantee of free or unlimited storage/bandwidth. Measure real upload sizes and duration before setting advertised limits.

## Acceptance checks for a future implementation

- Existing TikTok flow still works.
- Metadata-only requests do not create media files.
- Invalid, private, redirected-to-private, and unsupported URLs are rejected safely.
- File-size, duration, playlist, concurrency, and timeout limits are enforced server-side.
- Cancellation and failure always clean temporary files.
- Bot API and MTProto delivery report which identity sent the message.
- No Telegram token, API hash, phone number, session string, or media payload appears in logs.
