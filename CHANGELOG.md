# Changelog

## 1.0.0 — 2026-12-19

First public documented release. No functional changes to Cartographer's engine, hooks, or CLI.

- Added cropped watermark-free Cartographer logo and square icon (`docs/assets/cartographer-logo.png`, `docs/assets/cartographer-icon.png`, `.claude-plugin/icon.png`).
- Replaced Mermaid diagrams in `README.md` and `docs/index.html` with validated Archify architecture, workflow, and sequence SVGs plus interactive HTML views (`docs/diagrams/`).
- Added a crisp SVG token-savings chart (`docs/diagrams/token-savings.svg`).
- Tightened and polished `README.md` and redesigned `docs/index.html` around the dark-navy and teal visual identity.
- Added low-context release automation (`skills/release/SKILL.md` and `scripts/release.mjs`) to bump versions, test, tag, publish to GitHub Packages, and create GitHub Releases in one command.

## 0.2.0 — 2026-12-19

- npm package `@vishalrai123/cartographer` (GitHub Packages, or `npm install -g github:vishalrai123/Cartographer`) with a `cartographer` CLI: `install claude`, `install antigravity`, `setup`, `run`, `scope`.
- Google Antigravity plugin: `.antigravity-plugin/plugin.json`, a native `hooks.json` (PostToolUse on `write_file|edit_file|run_command`, Stop with a 180 s timeout) and the `hooks/agy.mjs` adapter. Skills resolve the plugin folder in both agents.
- `setup.mjs` refuses a folder without `package.json` (writes nothing) and lists nested app folders, e.g. `site/`.
- `run.mjs --mode check` exits 2 (not checked) instead of 0 when the edited files reach routes that have no contract yet.
- Map proposes extra states only from each page's default view.
- Design document site and diagrams.

## 0.1.0 — 2026-12-19

First release.

- `/cartographer:map` sets up a project, then captures every control on the chosen routes at desktop and mobile widths into committed Playwright contracts. A contract holds locators, visibility, what covers each control, what clicking it does, ARIA snapshots and recorded API data (HAR). It then proposes tabs, menus and dialogs as extra states to lock.
- `/cartographer:guard <task>` maps a UI task to the routes it affects through the reverse import graph and captures any missing contracts before editing. It records the changes the task asks for as allowed, checks the result, fixes regressions in up to 3 attempts, then re-locks the new design.
- Automatic gate on Stop and SubagentStop. It tracks UI files edited with Edit and Write, and also through Bash or PowerShell (needs git). It checks only the affected routes and blocks with the exact list of regressions. A check that could not run is reported as "not checked", never as passed.
- Reason codes: REMOVED, RENAMED, HIDDEN, ZERO_SIZE, DISABLED, OBSCURED, EFFECT_LOST, EFFECT_CHANGED, ARIA_DIFF, PAGE_ERROR.
- Safe by default: mutating requests are answered locally and never sent. Secret-looking headers, cookies and query params are redacted from recorded data, and `/api/auth/` is never recorded.
- Next.js App Router route auto-detection; other frameworks through `routes` config.
- `setup.mjs` copies the engine into the project and prints a GitHub Actions job. Manual re-baseline with `CARTOGRAPHER_UPDATE=1`.
- Tested on a demo site: unit, acceptance and live Claude Code smoke tests (`docs/superpowers/notes/2026-12-18-smoke.md`).
