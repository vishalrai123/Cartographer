# Changelog

## 0.1.0 — 2026-12-18

- `/cartographer:map`: captures controls per route and viewport (desktop, mobile) into committed Playwright contracts, with ARIA snapshots, effect probes and HAR-backed data.
- `/cartographer:guard`: scopes a UI task to affected routes via the reverse import graph, checks before finishing, self-heals up to 3 attempts, then locks new controls.
- Stop/SubagentStop regression gate and edit-tracking hooks (Claude Code).
- Reason codes: REMOVED, RENAMED, HIDDEN, ZERO_SIZE, DISABLED, OBSCURED, EFFECT_LOST, EFFECT_CHANGED, ARIA_DIFF, PAGE_ERROR.
- Next.js App Router route auto-detection; other frameworks via `routes` config.
- Setup script with GitHub Actions snippet; human re-baseline via `CARTOGRAPHER_UPDATE=1`.
