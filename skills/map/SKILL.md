---
name: map
description: Use when the user wants to map a web UI's controls into committed Playwright contracts, set up Cartographer in a project, or re-baseline routes, e.g. "/cartographer:map", "map my pages", "set up Cartographer".
argument-hint: "[route…]"
---

# Cartographer: map

Capture every control of chosen routes into contracts under `<testDir>` (default `tests/cartographer/`). Run all commands in a shell (in Claude Code, the Bash tool). `<cart>` is the Cartographer plugin folder: `${CLAUDE_PLUGIN_ROOT}`. If that is not an absolute path (agents other than Claude Code leave it as written), use the folder two levels above this SKILL.md; in Antigravity that is normally `~/.gemini/config/plugins/cartographer`.

1. **Root.** Use the directory with `package.json` nearest the cwd (the cwd or an ancestor; if neither has one, the app is in a subfolder). Call it `<root>`.
2. **Setup.** Run `node "<cart>/scripts/setup.mjs" --root "<root>"`. It prints JSON `{ created, updated, playwrightInstalled, notes }`. If it prints `{ error, candidates }` instead, `<root>` has no `package.json` and nothing was written: use the one folder in `candidates` (ask the user if there are several, stop if none) as `<root>` and re-run.
3. **Playwright.** If `playwrightInstalled` is false, ask the user before running `npm i -D @playwright/test` and `npx playwright install chromium` in `<root>`.
4. **Config.** If `created` includes `cartographer.config.json`, show `baseUrl`, `devCommand` and `data` (`har`|`demo`|`live`) in one short message and apply the user's corrections to the file. If the project needs `env` (e.g. demo mode), tell the user: with `env`, run your own dev server with the same env or stop it before checks (a reused server ignores it); `har` does not cover server-side (RSC/SSR) data.
5. **Routes.** Run `node "<cart>/scripts/scope.mjs" --root "<root>" --list-routes`.
   - Dynamic routes without a sample are omitted and named in `warnings` (`no sample for [x]`). For each, ask the user for a value, write it to `samples.x`, and re-run `--list-routes`.
   - If the list is empty (not Next.js App Router), ask for the page URLs and the entry file of each. Write `routes` (`{ "<file>": "<url>" }`) and `pages` (the URLs).
   - Otherwise use the routes given as arguments, else ask which (default all, at most 10), and write them to `pages`.
6. **Capture.** Run `node "<cart>/scripts/run.mjs" --root "<root>" --mode update`.
7. **States.** Read `candidates[]` (`kind`, `name`, `locator`) from `.cartographer/results/*.json`, or the `candidate <kind> "<name>" <locator JSON>` lines of the summary. Propose them in one message. Write accepted ones to `config.states[route]` as `{ "name": "...", "steps": [{ "click": <locator> }] }`. Write `[{"route": "...", "state": "..."}]` for them to `<root>/.cartographer/targets.json` with your file-writing tool, then run `node "<cart>/scripts/run.mjs" --root "<root>" --mode update --targets-file .cartographer/targets.json`.
8. **Report.** Show the run summary and the GitHub Actions job from setup `notes`. Remind the user to commit `cartographer.config.json`, `playwright.cartographer.config.mjs` and `<testDir>/`.

Exit codes of `run.mjs`: 0 pass or nothing to check (no route reached, no edits), 1 regressions, 2 not checked. On 2, read the printed reason (no contracts yet, Playwright missing, app unreachable, timeout, Playwright failure), ask the user to fix it (start the dev server or set `devCommand`), and never report it as success.
