<div align="center">

<img src="docs/assets/cartographer-logo.png" width="220" alt="Cartographer">

# Cartographer

**Let AI agents redesign your UI without breaking what already works.**

[![CI](https://github.com/vishalrai123/Cartographer/actions/workflows/ci.yml/badge.svg)](https://github.com/vishalrai123/Cartographer/actions/workflows/ci.yml)
![version](https://img.shields.io/badge/version-1.0.0-2dd4bf)
![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757)
![Antigravity plugin](https://img.shields.io/badge/Antigravity-plugin-4285f4)
![npm](https://img.shields.io/badge/npm-%40vishalrai123%2Fcartographer-cb3837)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

[**Docs & diagrams**](https://vishalrai123.github.io/Cartographer/) · [Install](#install) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Token savings](#why-it-saves-tokens) · [Config](#config-reference)

</div>

Cartographer maps every interactive control on your web pages (buttons, links, inputs, tabs, menus, dialogs) together with what clicking it does, and commits that map as Playwright **contracts**. Whenever an AI agent edits UI files, a **gate** re-checks only the pages those files reach. If something broke, the agent gets a short list of exactly what broke and fixes it in the same turn — without undoing the change you asked for.

It plugs into **Claude Code** and **Google Antigravity**, installs from a marketplace, a GitHub URL, or **npm**, and works with any design skill or prompt. Cartographer never changes how the agent designs; it only ensures nothing that worked before stops working.

When an edit breaks the page, the agent sees:

```text
Cartographer: 16 regression(s) (attempt 1 of 3). Fix them without undoing the requested change:
/@default [desktop] OBSCURED link "Home" — covered by div.glow
/@default [desktop] OBSCURED button "Refresh" — covered by div.glow
/@default [mobile] OBSCURED tab "Holdings" — covered by div.glow
...
```

The agent makes the overlay click-through (`pointer-events: none`), the next check passes, and the turn ends with:

```text
Cartographer: 1 route(s) checked, no regressions.
```

---

## Why it saves tokens

UI work with agents burns tokens in the verification loop: screenshots, re-reading components, exploring the repo to see what a change touches, and debugging sessions days later for something that silently broke. Cartographer moves all of that out of the context window.

| Without Cartographer | With Cartographer |
|---|---|
| Agent explores the repo to guess which pages a change touches | Reverse import graph maps edited files to routes; the agent reads nothing |
| Screenshots to "check" the result (~1,400 tokens per 1280×800 image, per width, per state) — and a picture cannot tell if a button is covered or dead | Playwright checks every control's locator, visibility, size, enabled state, coverage, and click effect off-context |
| Raw test output or stack traces pasted back into chat | One line per broken control, with reason code and covering element (`covered by div.glow`) |
| Regressions discovered later in a fresh session | Caught and fixed in the same turn while context is still hot |
| Test specs loaded into context to maintain them | Contracts stay on disk and in git; agents never read them, and CI reuses them for free |

<p align="center">
  <img src="docs/diagrams/token-savings.svg" width="880" alt="Tokens read by the agent to verify one UI change: Screenshots 7200, Raw Playwright output 1970, Cartographer delta 420, Pass notice 15">
</p>

---

## How it works

<p align="center">
  <a href="https://vishalrai123.github.io/Cartographer/diagrams/architecture.html">
    <img src="docs/diagrams/architecture.svg" width="880" alt="Cartographer system architecture">
  </a>
</p>
<p align="center"><sub>Click the diagram to open the interactive Archify explorer (zoom, pan, light/dark toggle).</sub></p>

1. **Map** (`/cartographer:map` · Antigravity `/map`) — Opens each chosen page in Chromium at desktop (1280 px) and mobile (390 px) widths. For every control it records a stable locator (role + accessible name, test id, or id), visibility, size, enabled state, whether anything covers it, and the effect of clicking it (navigation, network call, dialog, expanded menu, or DOM change). It also proposes extra **states** (tabs, menus, dialogs) and records API responses so later checks replay the same data.
2. **Gate** (automatic, every turn) — Hooks record which UI files the agent edits, including shell edits. When the agent stops, Cartographer traces the import graph from those files to the pages they reach and checks only those. A pass prints one line. A regression blocks the turn with the delta (up to 3 attempts). An unrunnable check reports **not checked**, never passed.
3. **Guard** (`/cartographer:guard <task>` · Antigravity `/guard`) — Wraps a planned redesign: captures missing contracts first, writes requested removals/renames to an allow list, lets any design skill run, checks the result, and re-locks the new baseline.
4. **CI** — Runs the exact same contracts as a plain Playwright test in GitHub Actions, protecting PRs from humans and other tools alike.

### Workflows: map, guard, and automatic gate

<p align="center">
  <a href="https://vishalrai123.github.io/Cartographer/diagrams/workflow.html">
    <img src="docs/diagrams/workflow.svg" width="880" alt="Cartographer workflows: map, guard, and automatic gate">
  </a>
</p>
<p align="center"><sub>Click to explore interactively.</sub></p>

### One agent turn, end to end

<p align="center">
  <a href="https://vishalrai123.github.io/Cartographer/diagrams/turn-sequence.html">
    <img src="docs/diagrams/turn-sequence.svg" width="880" alt="Sequence diagram showing one agent turn checked end to end">
  </a>
</p>
<p align="center"><sub>Click to explore interactively.</sub></p>

> Mapping is safe against real backends: mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`, beacons) are intercepted and answered locally with `200 {}`.

---

## What it checks

Every control on every mapped page and state, at every configured viewport. A delta line reports the route, state, width, reason code, and control.

| Code | Meaning |
|---|---|
| `REMOVED` | A mapped control is gone |
| `RENAMED` | The control exists with a different accessible name |
| `HIDDEN` | Present in the DOM but not visible |
| `ZERO_SIZE` | Collapsed to zero width or height |
| `DISABLED` | Became disabled |
| `OBSCURED` | Another element covers it, blocking clicks |
| `EFFECT_LOST` | Clicking no longer does what it did |
| `EFFECT_CHANGED` | Clicking now does something different |
| `ARIA_DIFF` | Accessibility tree differs (warns unless `aria: "gate"`) |
| `PAGE_ERROR` | Page threw an error or returned HTTP 400+ |

Controls without a stable locator (no unique role+name, test id, or id) are still checked, but their regressions warn and never block.

---

## Definitions

| Term | Meaning |
|---|---|
| **Contract** | `tests/cartographer/contracts/<route>@<state>.json` — committed baseline of controls, effects, ARIA snapshot, and recorded API data. |
| **Route** | A page URL such as `/pricing`. Auto-detected for Next.js App Router, or listed in `routes` / `pages`. |
| **State** | A page variant reached by steps from load (tab clicked, menu opened). `default` is the page as loaded. |
| **Scope** | The routes and states an edited file reaches through the reverse import graph. |
| **Gate** | The end-of-turn hook check. Passes, blocks with a delta, or reports not checked. |
| **Delta** | Compact regression report sent back to the agent: one line per broken control. |
| **Guard** | `/cartographer:guard <task>` — planned redesign with intended removals pre-approved and final re-lock. |
| **Allow list** | `.cartographer/allow.json` — changes the task explicitly asked for so they are not flagged. |
| **Re-lock** | Re-capturing contracts after an approved change so the new design becomes the baseline. |

---

## What it supports

| Area | Supported |
|---|---|
| Agents | Claude Code (marketplace plugin), Google Antigravity (plugin), any other agent or CI via CLI / Playwright |
| Frameworks | Next.js App Router (auto-detected); React, Vue, Svelte, Astro, Vite, and plain HTML via `routes` / `pages` |
| UI files tracked | `.tsx .jsx .ts .js .mjs .vue .svelte .astro .css .scss .sass .less .html .mdx` |
| Edits tracked | File-edit tools plus shell edits (`Bash`, PowerShell, Antigravity `run_command`) via `git status` |
| Page states | Tabs, menus, dialogs, and any `click`, `fill`, `press`, or `hover` steps |
| Data modes | `har` (recorded API replay), `demo` (app demo mode via `env`), `live` |
| Auth | Playwright `auth.storageState` for logged-in routes |
| Viewports | Desktop 1280×800 and mobile 390×844 by default (configurable) |
| Runtime | Node.js 20+, `@playwright/test` with Chromium in the target project |

---

## Install

Pick whichever fits your setup — all three install the same plugin.

### Claude Code

Inside Claude Code:

```text
/plugin marketplace add vishalrai123/Cartographer
/plugin install cartographer@cartographer
```

Or from a terminal:

```bash
claude plugin install cartographer --marketplace vishalrai123/Cartographer
```

Restart Claude Code. `/cartographer:map` and `/cartographer:guard` are then available.

| Task | Command |
|---|---|
| Update | `claude plugin marketplace update cartographer`, then `claude plugin update cartographer@cartographer` |
| Disable | `claude plugin disable cartographer@cartographer` |
| Remove | `claude plugin uninstall cartographer@cartographer` |

### Google Antigravity

```bash
agy plugin install https://github.com/vishalrai123/Cartographer
```

Or clone directly into Antigravity's global plugin directory and restart:

```bash
git clone https://github.com/vishalrai123/Cartographer ~/.gemini/config/plugins/cartographer
```

Use `/map` and `/guard`, or ask the agent to map your pages or make a guarded UI change. Remove with `agy plugin uninstall cartographer`.

### npm

Ships the plugin plus a `cartographer` CLI for either agent, scripts, or CI.

Straight from GitHub:

```bash
npm install -g github:vishalrai123/Cartographer
```

Or from GitHub Packages (add to `~/.npmrc` with a token that has `read:packages`):

```ini
@vishalrai123:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<your GitHub token>
```

```bash
npm install -g @vishalrai123/cartographer
```

| Command | What it does |
|---|---|
| `cartographer install claude` | Installs the Claude Code plugin from the marketplace |
| `cartographer install antigravity` | Installs the Antigravity plugin into `~/.gemini/config/plugins/cartographer` |
| `cartographer setup --root <app>` | Scaffolds Cartographer in a web project |
| `cartographer run --mode check --files <files>` | Checks routes reached by `<files>` (`0` pass, `1` regressions, `2` not checked) |
| `cartographer run --mode update` | Captures or re-baselines contracts for `pages` |
| `cartographer scope --list-routes` | Lists routes Cartographer can map |

---

## Quick start

Open your agent in the web app's folder (the one with `package.json`). Start your dev server, then:

```text
/cartographer:map
```

Setup detects `baseUrl`, `devCommand`, and data mode, asks which routes to map (up to 10), captures them, and proposes extra states (tabs, menus, dialogs). Commit the result:

```bash
git add cartographer.config.json playwright.cartographer.config.mjs tests/cartographer
git commit -m "Add Cartographer contracts"
```

From then on, every UI edit is checked automatically. For a planned redesign:

```text
/cartographer:guard redesign the pricing page as cards and remove the "Compare plans" link
```

### What happens at the end of a turn

| Result | Output | Blocks? |
|---|---|---|
| No UI files edited | nothing | no |
| Passed | `Cartographer: 2 route(s) checked, no regressions.` | no |
| Regressions | Compact delta sent back to the agent | yes (up to 3 attempts) |
| Not checked | `Cartographer: regressions not checked (<reason>)` | no |

After 3 failed attempts the gate stops blocking and saves the last delta in `.cartographer/last-delta.json`.

### Intended changes (`.cartographer/allow.json`)

Guard manages this file automatically. To approve a change by hand:

```json
[{ "control": "Compare plans", "change": "removed" }]
```

Valid `change` values: `removed`, `renamed`, `changed`. The file is gitignored run state and cleared when guard finishes.

### Manual re-baseline

```bash
# bash
CARTOGRAPHER_UPDATE=1 npx playwright test -c playwright.cartographer.config.mjs --grep " /pricing@"
```

```powershell
# PowerShell
$env:CARTOGRAPHER_UPDATE='1'; npx playwright test -c playwright.cartographer.config.mjs --grep " /pricing@"; Remove-Item Env:CARTOGRAPHER_UPDATE
```

The leading space in `" /pricing@"` matches only that route (use `" /@"` for home).

---

## How it's built

- **Zero runtime dependencies** — Plain Node.js ES modules using the Playwright and TypeScript already installed in your project.
- **Engine lives in your repo** — `setup` copies the check engine into `tests/cartographer/engine/`, so the gate, CI, and teammates run identical checks.
- **Hooks track, gate decides** — `hooks/track.mjs` records edited UI files; `hooks/gate.mjs` runs the scoped check on Stop/SubagentStop; `hooks/agy.mjs` adapts both for Antigravity.
- **Scope before browser** — `scripts/scope.mjs` builds a reverse import graph (using the TypeScript compiler API when available) before launching Chromium.
- **Deterministic & fail-safe** — API responses replay from HAR, animations are reduced, service workers are blocked, and unrunnable checks always report `not checked`.

## What gets committed

| Path | Commit? | Contents |
|---|---|---|
| `cartographer.config.json` | yes | Settings |
| `playwright.cartographer.config.mjs` | yes | Playwright config for gate and CI |
| `tests/cartographer/engine/` | yes | Check engine copied by setup |
| `tests/cartographer/contracts/` | yes | `<route>@<state>.json`, `*.aria.yml`, `*.har` |
| `.cartographer/` | no | Gitignored run state (edits, delta, allow list, lock) |

---

## CI

```yaml
jobs:
  cartographer:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test -c playwright.cartographer.config.mjs
```

---

## Config reference

`cartographer.config.json`:

| Key | Default | Meaning |
|---|---|---|
| `baseUrl` | `http://localhost:3000` (5173 for Vite) | App URL |
| `devCommand` | `npm run dev` if present, else `null` | Command to start the app when down |
| `env` | `{}` | Env vars for `devCommand` |
| `viewports` | 1280×800, 390×844 | Viewports captured |
| `data` | `"har"` | `har` replay, `demo` (via `env`), or `live` |
| `apiHosts` | `[]` | Extra API hosts to record/replay |
| `aria` | `"warn"` | `warn` or `gate` on ARIA snapshot diffs |
| `auth.storageState` | none | Playwright storage state for logged-in pages |
| `effects.maxPerRoute` | `40` | Max controls probed per route |
| `effects.deny` | `delete\|remove\|pay\|purchase\|logout\|log out\|sign out` | Names skipped when `safeOnly` is true |
| `effects.safeOnly` | `false` | Skip probing controls matching `deny` |
| `timeouts.settle` / `trial` / `gate` | `10000` / `1500` / `150000` ms | Network settle, click probe, total gate cap |
| `pages` | `[]` | Routes to map and re-capture |
| `states` | `{}` | Extra states per route (`click`, `fill`, `press`, `hover`) |
| `routes` | `{}` | Source file → URL(s) for non-Next.js apps |
| `samples` | `{}` | Dynamic segment values (e.g. `{ "slug": "hello" }`) |
| `testDir` | `tests/cartographer` | Engine and contract directory |
| `gate` | `"always"` | `always` or `guard-only` |
| `uiExtensions` | `.tsx .jsx .ts .js .mjs .vue .svelte .astro .css .scss .sass .less .html .mdx` | Files treated as UI |

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `not checked (could not reach http://…)` | Start your dev server or set `devCommand`. |
| `not checked (Playwright is not installed…)` | Run `npm i -D @playwright/test && npx playwright install chromium`. |
| `not checked (timeout)` | Map fewer pages, lower `effects.maxPerRoute`, or keep the dev server running. |
| Gate never runs | Ensure the agent runs in/below the folder with `cartographer.config.json` and `gate` is `"always"`. |
| Unrelated page flagged | Shared components reach multiple routes; approve in `allow.json` or re-baseline. |
| Data-driven controls flake | Use `data: "har"` (default), or `"demo"` for RSC/SSR apps. |
| `env` ignored | Stop any running dev server so Cartographer starts one with your `env`. |
| Many `ARIA_DIFF` warnings after Playwright upgrade | Snapshots vary by version; re-capture with `/cartographer:map`. |

Exit codes for `scripts/run.mjs`: `0` passed / nothing to check, `1` regressions, `2` not checked.

---

## Security & data

- **Trust** — The gate runs `devCommand` and `tests/cartographer/`. Enable only in repos you trust.
- **Recorded HAR data** — Secret-looking headers, cookies, and query params (`cookie`, `authorization`, `token`, `secret`, `session`, `csrf`, `api-key`) are redacted, and `/api/auth/` is never recorded. Response bodies are not redacted; review them before committing or use `data: "demo"`.
- **Safe probing** — `POST`, `PUT`, `PATCH`, `DELETE`, beacons, and keepalive requests are answered locally.
- **No telemetry** — The plugin only contacts your app's own URLs.

---

## Development & releases

```bash
npm ci
npx playwright install chromium
npm test                 # unit tests
npm run test:perf        # import-graph speed budget
npm run test:acceptance  # real Chromium acceptance suite (~10 min)
claude plugin validate .
```

Use the bundled `skills/release/` skill (or `scripts/release.mjs`) to bump versions, validate, tag, publish to GitHub Packages, and create a GitHub Release with minimal token overhead.

| Path | Contents |
|---|---|
| `skills/` | `map`, `guard`, and `release` skills |
| `hooks/` | `track.mjs`, `gate.mjs`, `agy.mjs` |
| `.claude-plugin/`, `.antigravity-plugin/`, `hooks.json` | Agent manifests and native hooks |
| `scripts/` | `setup.mjs`, `scope.mjs`, `run.mjs`, `release.mjs`, `lib/` |
| `templates/` | Playwright engine copied into target projects |
| `test/` | Unit, perf, acceptance, and smoke suites |
| `bin/` | `cartographer` CLI |
| `docs/` | Docs site, brand assets, Archify diagrams & SVGs |

## License

MIT — see [LICENSE](LICENSE).
