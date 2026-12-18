---
name: map
description: Use when the user wants to map a web UI's controls into committed Playwright contracts, set up Cartographer in a project, or re-baseline routes, e.g. "/cartographer:map", "map my pages", "set up Cartographer".
argument-hint: "[route…]"
---

# Cartographer: map

Capture every control of chosen routes into contracts under `tests/cartographer/`.

1. **Root.** Use the directory with `package.json` nearest the cwd. Call it `<root>`.
2. **Setup.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs" --root "<root>"`. It prints JSON `{ created, updated, playwrightInstalled, notes }`.
3. **Playwright.** If `playwrightInstalled` is false, ask the user before running `npm i -D @playwright/test` and `npx playwright install chromium` in `<root>`.
4. **Config.** If `created` includes `cartographer.config.json`, show `baseUrl`, `devCommand` and `data` (`har`|`demo`|`live`) in one short message and apply the user's corrections to the file.
5. **Routes.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/scope.mjs" --root "<root>" --list-routes`. Use the routes given as arguments; otherwise ask which (default all, at most 10). Write them to `pages` in `cartographer.config.json`. For each dynamic route (`/blog/[slug]`) ask for a sample value and write it to `samples`. If the list is empty, ask for URLs and write them to `routes` (`{ "src/file.tsx": "/url" }`).
6. **Capture.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/run.mjs" --root "<root>" --mode update`.
7. **States.** The summary lists `candidates` (tabs, menus, dialogs). Propose them in one message. Write accepted ones to `states` as `{ "<route>": [{ "name": "...", "steps": [...] }] }`; step forms: `{click: L}`, `{fill: {locator: L, value}}`, `{press: key}`, `{hover: L}` with `L` = `{role,name}` | `{testId}` | `{id}` | `{css}`. Re-run step 6.
8. **Report.** Show the run summary and the GitHub Actions snippet from setup `notes`. Remind the user to commit `cartographer.config.json`, `playwright.cartographer.config.mjs` and `tests/cartographer/`.

Exit code 2 from `run.mjs` means the app was not reachable: ask the user to start the dev server or set `devCommand`.
