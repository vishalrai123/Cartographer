<div align="center">

<img src=".claude-plugin/icon.png" width="96" alt="Cartographer logo">

# Cartographer

**Let AI agents redesign your UI without breaking what already works.**

[![CI](https://github.com/vishalrai123/Cartographer/actions/workflows/ci.yml/badge.svg)](https://github.com/vishalrai123/Cartographer/actions/workflows/ci.yml)
![version](https://img.shields.io/badge/version-0.2.0-2f6feb)
![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757)
![Antigravity plugin](https://img.shields.io/badge/Antigravity-plugin-4285f4)
![npm](https://img.shields.io/badge/npm-%40vishalrai123%2Fcartographer-cb3837)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

[**Design document**](https://vishalrai123.github.io/Cartographer/) · [Install](#install) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Token savings](#why-it-saves-tokens)

</div>

Cartographer maps every control on your web pages (buttons, links, inputs, tabs, menus, dialogs) together with what clicking it does, and commits that map as Playwright **contracts**. Whenever an AI agent edits UI files, a **gate** re-checks only the pages those files reach. If something broke, the agent gets a short list of exactly what broke and fixes it in the same turn, without undoing the change you asked for.

It plugs into **Claude Code** and **Google Antigravity**, installs from a marketplace, a GitHub URL or **npm**, and works with any design skill or prompt: impeccable, taste-skill, archify or plain instructions. Cartographer never changes how the agent designs. It only makes sure nothing that worked before stops working.

What the agent sees when an edit breaks the page:

```
Cartographer: 16 regression(s) (attempt 1 of 3). Fix them without undoing the requested change:
/@default [desktop] OBSCURED link "Home" — covered by div.glow
/@default [desktop] OBSCURED button "Refresh" — covered by div.glow
/@default [mobile] OBSCURED tab "Holdings" — covered by div.glow
...
```

The agent makes the overlay click-through (`pointer-events: none`), the next check passes, and the turn ends with `Cartographer: 1 route(s) checked, no regressions.`

## Why it saves tokens

UI work with agents burns tokens in the verification loop: screenshots, re-reading components, exploring the repo for what a change touches, and debugging sessions days later for something that silently broke. Cartographer moves all of that out of the context window.

| Without Cartographer | With Cartographer |
|---|---|
| The agent explores the repo to guess which pages a change touches | The import graph maps edited files to routes; the agent reads nothing |
| Screenshots to "check" the result: ~1,400 tokens per 1280×800 image, per width, per page state, and a picture can't tell that a button is covered or no longer does anything | Playwright checks every control's locator, visibility, size, enabled state, coverage and click effect off-context |
| Raw test output or stack traces pasted back into the chat | One line per broken control, with the reason and the culprit (`covered by div.glow`) |
| Regressions found later, in a new session that has to rediscover the code | Caught and fixed in the same turn, while the agent still has the context |
| Test specs and expectations read into context to maintain them | Contracts live on disk and in git; the agent never reads them, and CI reuses them for free |

Measured on the bundled demo app (tokens ≈ characters ÷ 4; image tokens ≈ width × height ÷ 750):

```mermaid
xychart-beta
    title "Tokens the agent reads to verify one UI change (demo app)"
    x-axis ["Screenshots, 4 page states x 2 widths", "Raw Playwright output", "Cartographer delta (16 regressions)", "Cartographer pass notice"]
    y-axis "tokens" 0 --> 8000
    bar [7200, 1970, 420, 15]
```

The contracts behind that check are 18.6 KB (about 4,700 tokens) and never enter the context.

## How it works

```mermaid
flowchart LR
    subgraph AG["AI agent: Claude Code or Antigravity"]
        SK["Skills<br/>map · guard"]
        ED["File edits<br/>edit tools + shell"]
    end
    subgraph PL["Cartographer plugin"]
        TR["track hook<br/>records edited UI files"]
        GT["gate hook<br/>runs on Stop"]
        SC["scope<br/>import graph to routes"]
        RN["runner<br/>check · update · delta"]
    end
    subgraph PR["Your project (committed)"]
        EN["Playwright engine<br/>tests/cartographer/engine"]
        CT["Contracts<br/>route@state.json, ARIA, HAR"]
    end
    ST[(".cartographer/<br/>tracked edits, allow list")]
    BR["Chromium<br/>desktop + mobile"]
    APP["Your dev server"]
    CI["CI: same Playwright test"]
    ED --> TR --> ST
    SK --> RN
    GT --> ST
    GT --> SC --> RN
    RN --> EN --> BR --> APP
    EN <--> CT
    GT -. "delta or notice" .-> AG
    CT --> CI
```

1. **Map** (`/cartographer:map`). Cartographer opens each chosen page in Chromium at desktop (1280 px) and mobile (390 px) widths. For every control it records a stable locator (role and accessible name, test id or id), visibility, size, enabled state, whether anything covers it, and the effect of clicking it: a navigation, a network request, a dialog, an expanded menu or a DOM change. It also proposes extra **states** worth locking, such as tabs, menus and dialogs, and records API responses so later checks replay the same data.
2. **Gate** (automatic, every turn). Hooks note which UI files the agent edits, including edits made through the shell. When the agent stops, Cartographer follows the import graph from those files to the pages they reach and checks only those. A pass prints one line. A regression blocks the turn with the delta, up to 3 fix attempts. A page that could not be checked is reported as **not checked**, never as passed.
3. **Guard** (`/cartographer:guard <task>`). The careful path for a planned redesign: capture any missing contracts first, write the removals and renames the task asks for to an allow list, do the task with any design skill, check, then re-lock the pages so the new design becomes the baseline.
4. **CI.** The same contracts run as a plain Playwright test in CI, so they also protect pull requests made by people or by other tools.

```mermaid
flowchart TB
    subgraph MAP["/cartographer:map (once)"]
        M1[Setup: config, engine, Playwright config] --> M2[Pick routes<br/>auto-detected for Next.js]
        M2 --> M3[Capture contracts] --> M4[Propose tabs, menus, dialogs as states]
        M4 --> M5[Capture accepted states] --> M6[Commit contracts]
    end
    subgraph GUARD["/cartographer:guard task (planned change)"]
        G1[Scope the files the task names] --> G2[Capture missing contracts]
        G2 --> G3[Allow list: removals the task asks for]
        G3 --> G4[Do the task with any design skill]
        G4 --> G5{Check}
        G5 -- regressions --> G6[Fix only what the delta names] --> G5
        G5 -- passed --> G7[Re-lock: new design is the baseline]
    end
    subgraph GATE["Automatic gate (every turn)"]
        A1[Edits tracked] --> A2[Agent stops] --> A3[Check reached routes]
        A3 -- passed --> A4[One-line notice]
        A3 -- regressions --> A5[Block with delta, up to 3 attempts] --> A2
        A3 -- could not run --> A6[Not checked notice]
    end
    MAP --> GUARD
    MAP --> GATE
```

One turn, end to end:

```mermaid
sequenceDiagram
    actor U as You
    participant A as Agent
    participant T as track hook
    participant G as gate hook
    participant S as scope
    participant P as Playwright + Chromium
    U->>A: Restyle the header
    A->>A: Edit HeaderNav.tsx
    A->>T: PostToolUse
    T->>T: Record HeaderNav.tsx
    A->>G: Stop
    G->>S: Which routes does HeaderNav.tsx reach?
    S-->>G: / (default, Overview, Holdings)
    G->>P: Check / at desktop and mobile against contracts
    P-->>G: FAILED: 16 x OBSCURED, covered by div.glow
    G-->>A: Block the stop with a ~420-token delta
    A->>A: Add pointer-events: none to .glow
    A->>G: Stop
    G->>P: Re-check /
    P-->>G: PASSED
    G-->>U: 1 route(s) checked, no regressions
```

The gate's decision at the end of a turn:

```mermaid
flowchart LR
    A[Agent stops] --> B{UI files edited?}
    B -- no --> Z[Nothing to do]
    B -- yes --> C[Import graph: files to routes]
    C --> D[Playwright check of those routes<br/>desktop + mobile, every state]
    D --> E{Result}
    E -- passed --> F["Notice: N route(s) checked, no regressions"]
    E -- regressions --> G[Block the stop with the delta]
    G --> H[Agent fixes only the named controls]
    H --> A
    E -- could not run --> I["Notice: not checked (reason)"]
```

Mapping is safe to run against a real backend: mutating requests (POST, PUT, PATCH, DELETE, beacons) are never sent. They are answered locally with `200 {}`, so mapping never deletes, pays for or submits anything.

## What it checks

Every control on every mapped page and state, at every width. A delta line names the route, state, width, reason code and control:


| Code | Meaning |
|---|---|
| `REMOVED` | A mapped control is gone |
| `RENAMED` | The control exists with a different accessible name |
| `HIDDEN` | In the DOM but not visible |
| `ZERO_SIZE` | Has no width or height |
| `DISABLED` | Became disabled |
| `OBSCURED` | Another element covers it, so clicks hit that element instead |
| `EFFECT_LOST` | Clicking no longer does what it did |
| `EFFECT_CHANGED` | Clicking now does something different |
| `ARIA_DIFF` | The accessibility tree differs (a warning unless `aria: "gate"`) |
| `PAGE_ERROR` | The page throws, or answers with HTTP 400 or above |

Controls without a stable locator (no unique role and name, test id or id) are still checked, but their regressions are warnings and never block.

## Definitions

| Term | Meaning |
|---|---|
| **Contract** | `tests/cartographer/contracts/<route>@<state>.json`: every control of one page state with its locator, visibility, size, enabled state, coverage and click effect, plus an accessibility snapshot and recorded API data. Committed to git. |
| **Route** | A page URL such as `/pricing`. Auto-detected for the Next.js App Router, or listed in `routes` / `pages`. |
| **State** | A page as it looks after a few steps from load (a tab clicked, a dialog opened). `default` is the page as loaded. |
| **Scope** | The routes and states an edit can affect, found by following the project's import graph from the edited files. |
| **Gate** | The end-of-turn check run by the plugin's hooks. It passes, blocks with a delta, or reports not checked. |
| **Delta** | The compact list of regressions sent back to the agent: one line per broken control. |
| **Guard** | The `/cartographer:guard <task>` skill: a planned change with intended removals approved up front and the result re-locked. |
| **Allow list** | `.cartographer/allow.json`: changes the task explicitly asked for, so they are not reported. |
| **Re-lock** | Re-capturing contracts after an approved change, so the new design becomes the baseline. |

## What it supports

| Area | Supported |
|---|---|
| Agents | Claude Code (plugin marketplace), Google Antigravity (plugin), any other agent or CI through the `cartographer` CLI and the Playwright test |
| Frameworks | Next.js App Router routes auto-detected; React, Vue, Svelte, Astro, Vite and plain HTML through `routes` and `pages` |
| UI files tracked | `.tsx .jsx .ts .js .mjs .vue .svelte .astro .css .scss .sass .less .html .mdx` |
| Edits tracked | the agent's file-edit tools, plus shell edits (Bash, PowerShell, Antigravity `run_command`) through `git status` |
| Page states | tabs, menus, dialogs and any click, fill, press or hover steps you add |
| Data | `har` (recorded API data replayed), `demo` (your app's own demo mode via `env`), `live` |
| Logged-in pages | Playwright `auth.storageState` |
| Viewports | desktop 1280×800 and mobile 390×844 by default, configurable |
| Runtime | Node.js 20+, `@playwright/test` with Chromium in the project you protect |

## Install

Pick whichever fits your setup. All three install the same plugin.

### Claude Code

Inside Claude Code:

```
/plugin marketplace add vishalrai123/Cartographer
/plugin install cartographer@cartographer
```

Or from a terminal, in one step:

```
claude plugin install cartographer --marketplace vishalrai123/Cartographer
```

Restart Claude Code. `/cartographer:map` and `/cartographer:guard` are then available.

| Task | Command |
|---|---|
| Update | `claude plugin marketplace update cartographer`, then `claude plugin update cartographer@cartographer` (restart to apply) |
| Turn off for now | `claude plugin disable cartographer@cartographer` |
| Remove | `claude plugin uninstall cartographer@cartographer` |

### Google Antigravity

```
agy plugin install https://github.com/vishalrai123/Cartographer
```

Or, without the `agy` CLI, put the plugin in Antigravity's global plugin folder and restart Antigravity:

```
git clone https://github.com/vishalrai123/Cartographer ~/.gemini/config/plugins/cartographer
```

The same repository carries the Antigravity manifest (`.antigravity-plugin/plugin.json`), native `hooks.json` and the same skills. Use `/map` and `/guard`, or just ask the agent to map your pages or to make a guarded UI change. The gate runs when the conversation stops and feeds regressions back the same way. Remove it with `agy plugin uninstall cartographer`.

### npm

The package ships the plugin plus a `cartographer` CLI that installs it into either agent and runs checks from any agent, script or CI job.

Straight from GitHub, no registry setup:

```
npm install -g github:vishalrai123/Cartographer
```

Or from GitHub Packages, after pointing the scope at GitHub's registry in `~/.npmrc` (GitHub Packages needs a token with `read:packages`):

```
@vishalrai123:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<your GitHub token>
```

```
npm install -g @vishalrai123/cartographer
```

Then:

| Command | What it does |
|---|---|
| `cartographer install claude` | Installs the Claude Code plugin from the marketplace |
| `cartographer install antigravity` | Installs the Antigravity plugin into `~/.gemini/config/plugins/cartographer` |
| `cartographer setup --root <app>` | Scaffolds Cartographer in a web project |
| `cartographer run --mode check --files <edited files>` | Checks the routes those files reach (exit 0 pass, 1 regressions, 2 not checked) |
| `cartographer run --mode update` | Captures or re-baselines contracts for `pages` |
| `cartographer scope --list-routes` | Lists the routes Cartographer can map |

## Quick start

Open your agent in the web app's folder (the one with `package.json`; for a repo whose app lives in a subfolder such as `site/`, that subfolder). Start your dev server, then:

```
/cartographer:map
```

The agent runs setup, shows the config it detected (`baseUrl`, `devCommand`, data mode) for you to correct, and asks which routes to map (up to 10). It captures them, then proposes extra states worth locking, such as tabs, menus and dialogs. Commit what it created:

```
git add cartographer.config.json playwright.cartographer.config.mjs tests/cartographer
git commit -m "Add Cartographer contracts"
```

From then on, every turn in which the agent edits UI is checked automatically. For a planned redesign, use guard:

```
/cartographer:guard redesign the pricing page as cards and remove the "Compare plans" link
```

Guard treats "remove the Compare plans link" as intended, so it is not reported. Anything else that disappears or stops working is. When the check passes, guard re-locks the changed pages. Commit the updated `tests/cartographer/` together with the UI change.

### What happens at the end of a turn

| Result | What you see | Does it block? |
|---|---|---|
| No UI files edited | nothing | no |
| Passed | `Cartographer: 2 route(s) checked, no regressions.` | no |
| Regressions | the list of regressions, sent back to the agent | yes, up to 3 attempts; then the agent hands over to you |
| Not checked | `Cartographer: regressions not checked (<reason>)` | no |

After 3 failed attempts the gate stops blocking and says `still failing after 3 fix attempts`; the last regression list is in `.cartographer/last-delta.json`. Fix it by hand, or approve the change as intended (see below). Under `/cartographer:guard`, the agent lays out these two options for you.

### Intended changes (`.cartographer/allow.json`)

Guard writes this file for you. To approve a change by hand, add an entry and re-run the check:

```json
[{ "control": "Compare plans", "change": "removed" }]
```

`change` is `removed`, `renamed` or `changed`. `control` is the control's name or id as shown in the regression list. The file is run state: it is gitignored and deleted when guard finishes. The agent is instructed never to add entries to make a check pass, only for changes you asked for or approved.

### Re-baselining by hand

When you change a page on purpose outside guard, re-capture it. Only routes listed in `pages` are re-captured.

bash:

```
CARTOGRAPHER_UPDATE=1 npx playwright test -c playwright.cartographer.config.mjs --grep " /pricing@"
```

PowerShell:

```
$env:CARTOGRAPHER_UPDATE='1'; npx playwright test -c playwright.cartographer.config.mjs --grep " /pricing@"; Remove-Item Env:CARTOGRAPHER_UPDATE
```

The leading space in `" /pricing@"` makes the pattern match only that route: test titles look like `cartographer.contracts.mjs › /pricing@default`. Use `" /@"` for the home page. The `Remove-Item` matters: without it, every later run in that shell silently re-baselines.

## How it's built

- **No runtime dependencies.** The plugin is plain Node.js ES modules. It uses the Playwright and TypeScript already in your project.
- **The engine lives in your repo.** `setup` copies a small Playwright engine into `tests/cartographer/engine/`, so the gate, your CI and your teammates all run exactly the same check.
- **Hooks track, the gate decides.** `hooks/track.mjs` records edited UI files after each edit; `hooks/gate.mjs` runs the scoped check when the agent stops. `hooks/agy.mjs` adapts both to Antigravity's hook format.
- **Scope before browser.** `scripts/scope.mjs` builds a reverse import graph (TypeScript compiler API when available, path aliases included) and maps files to routes before any browser starts.
- **Deterministic checks.** API data is recorded once and replayed, animations are reduced, service workers are blocked, and click effects are probed in isolated browser contexts.
- **Fail-safe by design.** A check that cannot run is "not checked", never "passed", and never blocks you.

## What gets committed

| Path | Commit? | What it is |
|---|---|---|
| `cartographer.config.json` | yes | your settings |
| `playwright.cartographer.config.mjs` | yes | Playwright config used by the gate and CI |
| `tests/cartographer/engine/` | yes | the check engine, copied in by setup |
| `tests/cartographer/contracts/` | yes | `<route>@<state>.json` controls and effects, `*.aria.yml` accessibility snapshots, `*.har` recorded API data |
| `.cartographer/` | no (gitignored by setup) | run state: tracked edits, results, allow list, lock |

## CI

Setup prints this job. Adjust it to your project, for example by adding `env` or a build step:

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

With `devCommand` set, Playwright starts the app itself in CI. Without it, start the app in an earlier step.

## Config reference (`cartographer.config.json`)

| Key | Default | Meaning |
|---|---|---|
| `baseUrl` | `http://localhost:3000` (5173 for Vite) | App URL |
| `devCommand` | `npm run dev` if the project has a `dev` script, else `null` | Command to start the app when it is down. The first check may take a minute while it starts. |
| `env` | `{}` | Env vars for `devCommand` |
| `viewports` | desktop 1280×800, mobile 390×844 | Viewports captured |
| `data` | `"har"` | `har` replays recorded API data; `demo` means the app runs its own demo or seed mode via `env` (nothing is recorded); `live` uses the real backend |
| `apiHosts` | `[]` | Extra hosts treated as API (recorded and replayed) |
| `aria` | `"warn"` | `warn` or `gate` on accessibility-tree differences |
| `auth.storageState` | none | Playwright storage-state file, for logged-in pages |
| `effects.maxPerRoute` | `40` | Max controls whose click effect is probed per route |
| `effects.deny` | `delete\|remove\|pay\|purchase\|logout\|log out\|sign out` | Names never clicked when `safeOnly` is on |
| `effects.safeOnly` | `false` | Skip probing controls matching `deny` |
| `timeouts.settle` / `trial` / `gate` | `10000` / `1500` / `150000` ms | Network settle cap, click probe, whole gate check (capped at 150 s) |
| `pages` | `[]` | Routes to map. Only these are re-captured. |
| `states` | `{}` | Extra states per route: `{ "/": [{ "name": "holdings", "steps": [{ "click": { "role": "tab", "name": "Holdings" } }] }] }`. Steps: `click`, `fill: {locator, value}`, `press`, `hover`. Locators: `{role, name}`, `{testId}`, `{id}` or `{css}`. |
| `routes` | `{}` | Source file → URL(s), for apps that are not Next.js, e.g. `{ "src/pages/Pricing.tsx": "/pricing" }` |
| `samples` | `{}` | Values for dynamic segments, e.g. `{ "slug": "hello" }` for `/blog/[slug]` |
| `testDir` | `tests/cartographer` | Where the engine and contracts live |
| `gate` | `"always"` | `always` checks every UI edit; `guard-only` checks only during `/cartographer:guard` |
| `uiExtensions` | `.tsx .jsx .ts .js .mjs .vue .svelte .astro .css .scss .sass .less .html .mdx` | Files treated as UI. Tests, `*.d.ts` and Next `route.ts` files never widen a check. |

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `not checked (could not reach http://…)` | The app is not running and there is no `devCommand`. Start it, or set `devCommand`. |
| `not checked (Playwright is not installed…)` | Run `npm i -D @playwright/test` and `npx playwright install chromium` in the project. |
| `not checked (timeout)` | The check took longer than `timeouts.gate`. Map fewer pages, set `effects.maxPerRoute` lower, or start the dev server yourself so the gate doesn't have to. |
| Gate never runs | The agent was opened above the folder with `cartographer.config.json`, `gate` is `guard-only`, or the edited files are not in `uiExtensions`. |
| A regression shows on a page you didn't touch | Shared components reach several pages, so this is usually real. If the change is intended, approve it in `allow.json`, or re-baseline that route. |
| Data-driven controls flip between runs | Use `data: "har"` (the default). For data fetched on the server (RSC/SSR), use `demo`. |
| `env` seems to be ignored | A dev server that is already running is reused as it is. Run your own server with the same env, or stop it so Cartographer starts one. |
| Lots of `ARIA_DIFF` after a Playwright upgrade | Snapshots depend on the Playwright version. Cartographer warns instead of gating in that case. Re-capture with `/cartographer:map`. |

`scripts/run.mjs` exit codes: 0 means passed or nothing to check (no route reached, no edits), 1 means regressions, 2 means not checked (including routes that have no contract yet).

## Security and data

- **Trust.** At the end of agent turns the gate runs this repo's `devCommand` and the engine in `tests/cartographer/`. Enable Cartographer only in repos you trust.
- **Recorded data is committed.** HAR files hold API response bodies. Secret-looking headers, cookies and query params (`cookie`, `authorization`, `token`, `secret`, `session`, `csrf`, `api-key`) are redacted, and `/api/auth/` is never recorded. Response bodies are not redacted, so review them before committing, or use `data: "demo"` for apps with sensitive data.
- **Nothing is sent from mutating calls.** POST, PUT, PATCH, DELETE, beacons and keepalive requests are answered locally.
- The plugin makes no network calls of its own apart from your app's URLs.

## Development

```
npm ci
npx playwright install chromium
npm test                 # unit tests (fast)
npm run test:perf        # import-graph speed budget
npm run test:acceptance  # real Chromium against the fixture app (~10 min)
claude plugin validate .
```

To try the plugin from a checkout: `claude --plugin-dir <path-to-checkout>` in Claude Code, or `agy plugin install ./Cartographer` in Antigravity. The live smoke test is in [test/smoke/README.md](test/smoke/README.md).

| Path | What |
|---|---|
| `skills/` | `/cartographer:map` and `/cartographer:guard` |
| `hooks/` | `track.mjs` records edited UI files; `gate.mjs` runs the check on Stop and SubagentStop; `agy.mjs` adapts both to Antigravity |
| `.claude-plugin/`, `.antigravity-plugin/`, `hooks.json` | Claude Code manifests; Antigravity manifest and native hooks |
| `scripts/` | `setup.mjs`, `scope.mjs` (import graph → routes), `run.mjs` (runs and reports checks), `lib/` |
| `templates/` | the engine and Playwright config copied into user projects |
| `test/` | unit, acceptance, perf and smoke tests; the fixture app |
| `bin/` | the `cartographer` npm CLI |
| `docs/` | design document site, diagrams, spec, plan, research |

## License

MIT. See [LICENSE](LICENSE).
