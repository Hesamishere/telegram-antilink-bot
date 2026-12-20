# Branching Policy

- `main` is the canonical integration branch for this fork.
- Keep feature branches short-lived. Merge completed work into `main` before deleting the feature branch.
- The CI workflow runs on pushes and pull requests. It validates Worker tests and syntax, Python downloader tests, Docker builds, and the bootstrap SQL.
- The production deployment workflow preserves the existing behavior: a push to `main` automatically runs the Node regression tests and Worker syntax checks, then deploys to Cloudflare using the configured repository secrets.
- The deployment workflow can also be started manually through `workflow_dispatch`.
- The merged-branch cleanup workflow only deletes the named consolidation branch after verifying that its head is an ancestor of `main`.

The fork's Deploy to Cloudflare badge intentionally points to the upstream repository, not this fork. Review the upstream source before starting that deployment flow. Each new deployment must use its own Telegram bot credentials and Sudo IDs.
