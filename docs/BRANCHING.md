# Branching Policy

- `main` is the canonical integration branch for this fork.
- Keep feature branches short-lived. Merge completed work into `main` before deleting the feature branch.
- GitHub Actions CI runs on pushes and pull requests; it does not deploy Cloudflare resources.
- Production deployment is a separate manual workflow and requires an explicit confirmation.
- The merged-branch cleanup workflow only deletes the named consolidation branch after verifying that its head is an ancestor of `main`.

The fork's Deploy to Cloudflare badge intentionally points to the upstream repository, not this fork. Review the upstream source before starting that deployment flow.
