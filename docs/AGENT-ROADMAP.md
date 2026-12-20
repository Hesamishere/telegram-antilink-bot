# Agent Work Roadmap

This document is a small execution plan for contributors or coding agents. It describes intended work; it does not claim that planned features already exist.

## Working rules

- Start with a read-only inventory. Trace current behavior and existing call sites before changing code.
- Keep the Cloudflare Worker as the webhook, command, moderation, and orchestration layer.
- Keep media downloading and large-file transport outside the Worker in independently deployable services.
- Each agent owns a clearly separated set of files. Do not let multiple agents edit `src/index.js` or shared configuration at the same time.
- The integration owner is the only agent allowed to wire new modules into the central entry point.
- Add focused tests with each behavior change. Preserve existing command behavior unless a change is explicitly approved.
- Do not commit secrets, Telegram session strings, user phone numbers, downloaded media, or generated files.
- Keep the first contribution small: documentation, deploy onboarding, and a technical roadmap. Feature implementation should be proposed as follow-up work.

## Suggested agent split

| Agent | Ownership | Deliverable |
| --- | --- | --- |
| Coordinator / integrator | Planning only; final integration into `src/index.js` | Task boundaries, interface contracts, review, integration |
| Worker structure agent | New files under `src/features/` only | Extract one bounded feature at a time from the large entry point |
| Telegram transport agent | New files under `src/transport/` and focused tests | Shared Telegram API transport, retries, file/message delivery contracts |
| Media / yt-dlp agent | `downloader/` only | General media job API, yt-dlp options, metadata, format selection, limits |
| MTProto agent | New `mtproto/` service only | Separate Docker service and upload adapter; no Worker entry-point edits |
| D1 agent | `schema.sql`, migration files, D1-focused tests | Migration strategy and schema/runtime alignment |
| CI/docs agent | `.github/`, `docs/`, README | CI, deployment docs, examples, contributor guidance |

## Execution order

### Phase 0 — Baseline and contracts
- Inventory current commands, modules, D1 tables, external APIs, and existing tests.
- Record which behaviors are confirmed working versus merely documented.
- Define request/response contracts between Worker, downloader, and optional MTProto service.
- Capture baseline test and syntax-check results in CI.

### Phase 1 — Safe modularization
- Extract one cohesive feature from `src/index.js` per change.
- Keep handlers thin and move business logic into feature modules.
- Use explicit dependency injection for D1, Telegram transport, environment variables, and logging.
- Add regression tests before moving the next feature.
- Avoid a giant one-shot rewrite.

### Phase 2 — Media service
- Expand yt-dlp behind a provider-neutral job API.
- Add metadata and format discovery before enabling downloads.
- Add bounded queues, timeouts, file-size/disk limits, cleanup, and clear error mapping.
- Add the optional MTProto delivery adapter only after the downloader API is stable.

### Phase 3 — Deployment and operations
- Add Railway-compatible container startup and health checks.
- Document Cloudflare, D1, Telegram webhook, Railway, and MTProto setup separately.
- Add CI checks for JavaScript, Python, Docker build, and contract tests where practical.
- Preserve automatic production deployment on pushes to `main`; run CI checks independently and keep deployment credentials in GitHub repository secrets.

## Definition of done

A task is complete when its interface is documented, focused tests pass in CI, failure cases are handled, logs avoid secrets and personal data, and no unrelated feature regresses. Do not mark an item complete merely because its code was generated.
