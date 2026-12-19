# Cartographer

**Let AI agents redesign your UI without breaking what already works.**

Cartographer is a Claude Code plugin. It records every control on your web pages (buttons, links, inputs, tabs, menus) together with what clicking it does, and saves the result as Playwright contracts that you commit to your repo. When Claude Code changes UI files, a gate checks those contracts at the end of the turn. If something broke, Claude is told exactly what broke and fixes it itself, up to 3 attempts, without undoing the change you asked for.

What Claude sees when an edit breaks the page:

```
Cartographer: 16 regression(s) (attempt 1 of 3). Fix them without undoing the requested change:
/@default [desktop] OBSCURED link "Home" — covered by div.glow
/@default [desktop] OBSCURED button "Refresh" — covered by div.glow
/@default [mobile] OBSCURED tab "Holdings" — covered by div.glow
...
```

Claude then makes the overlay click-through (`pointer-events: none`), the next check passes, and the turn ends.

It works with any design skill or prompt (impeccable, taste-skill, archify, or plain instructions). Cartographer does not change how Claude designs; it only checks the result.

## How it works

1. **Map** (`/cartographer:map`). Cartographer opens each chosen page in Chromium at desktop and mobile widths. For every control it records the locator, accessible name, visibility, whether something covers it, and the effect of clicking it: a navigation, a network request, a dialog, an expanded menu or a DOM change. API responses are recorded too, so later checks replay the same data. All of this goes into `tests/cartographer/`.
2. **Gate** (automatic). Hooks note which UI files Claude edits, including edits made through Bash or PowerShell. When Claude stops, or a subagent finishes, Cartographer works out which pages those files reach through the import graph and checks only those. If nothing broke, it prints one line. If something broke, the turn is blocked with the list of regressions. A page that could not be checked (server down, timeout) is reported as **not checked**, never as passed, and never blocks.
3. **Guard** (`/cartographer:guard <task>`). This is the careful path for a planned UI change. Cartographer captures any missing contracts first, writes the removals and renames the task asks for to an allow list, does the task, checks it, and then re-locks the pages so the new design becomes the baseline.
4. **CI.** The same contracts run as a plain Playwright test in CI, so they also protect pull requests made without Claude.

Mutating requests (POST, PUT, PATCH, DELETE, beacons) are never sent. They are answered locally with `200 {}`, so mapping a page never deletes, pays for or submits anything.

## Requirements

- Claude Code, or Google Antigravity (experimental, see below)
- Node.js 20 or later
- In the project you protect: `@playwright/test` and Chromium. `/cartographer:map` offers to install them: `npm i -D @playwright/test` and `npx playwright install chromium`.
- git, for tracking edits made through Bash or PowerShell. Edits made with Claude's Edit and Write tools are tracked without it.
- An app that serves its pages over HTTP: your dev server, or a `devCommand` Cartographer can start.

Route auto-detection covers the Next.js App Router. For any other framework, list the pages and their entry files in the config (see `routes`).

## Install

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

Restart Claude Code afterwards. `/plugin` should then list `cartographer`, and `/cartographer:map` and `/cartographer:guard` become available.

| Task | Command |
|---|---|
| Update | `claude plugin marketplace update cartographer`, then `claude plugin update cartographer@cartographer` (restart to apply) |
| Turn off for now | `claude plugin disable cartographer@cartographer` |
| Remove | `claude plugin uninstall cartographer@cartographer` |

### Antigravity (experimental)

The same repository is also an Antigravity plugin: `.antigravity-plugin/plugin.json`, native `hooks.json` and the same `skills/`. With the Antigravity CLI:

```
agy plugin install https://github.com/vishalrai123/Cartographer
```

If your `agy` version installs only from a local folder, clone the repo first and run `agy plugin install ./Cartographer`. Without the CLI, clone it straight into Antigravity's global plugin folder and restart Antigravity:

```
git clone https://github.com/vishalrai123/Cartographer ~/.gemini/config/plugins/cartographer
```

Then ask the agent to use the `map` skill, and later the `guard` skill, just as in Claude Code. Differences from Claude Code:

- The gate runs when the top-level conversation stops. Antigravity has no subagent-stop event, so a subagent's edits are checked when the main conversation finishes.
- Only regressions are shown, because they keep the agent working. Antigravity's Stop hook has no channel for the "passed" and "not checked" notices, so those go to the hook log (stderr).
- Edits through `run_command` are tracked by `git status` with a 60 s window, because Antigravity reports no command duration.
- Verified by running the hook commands through `cmd.exe` with Antigravity's documented hook input. Not yet verified in a live Antigravity session.

To remove it, run `agy plugin uninstall cartographer`, or delete `~/.gemini/config/plugins/cartographer`.

## Quick start

Open Claude Code in your project folder: the folder with `package.json`, which is where `cartographer.config.json` will be created. Start your dev server, then:

```
/cartographer:map
```

Claude runs setup, shows the config it detected (`baseUrl`, `devCommand`, data mode) for you to correct, and asks which routes to map (up to 10). It captures them, then proposes extra states worth locking, such as tabs, menus and dialogs. Commit what it created:

```
git add cartographer.config.json playwright.cartographer.config.mjs tests/cartographer
git commit -m "Add Cartographer contracts"
```

From then on, every turn in which Claude edits UI is checked automatically. For a planned redesign, use guard:

```
/cartographer:guard redesign the pricing page as cards and remove the "Compare plans" link
```

Guard treats "remove the Compare plans link" as intended, so it is not reported. Anything else that disappears or stops working is. When the check passes, guard re-locks the changed pages. Commit the updated `tests/cartographer/` together with the UI change.

### What happens at the end of a turn

| Result | What you see | Does it block? |
|---|---|---|
| No UI files edited | nothing | no |
| Passed | `Cartographer: 2 route(s) checked, no regressions.` | no |
| Regressions | the list of regressions, sent back to Claude | yes, up to 3 attempts; then Claude hands over to you |
| Not checked | `Cartographer: regressions not checked (<reason>)`, once | no |

After 3 failed attempts the gate stops blocking and says `still failing after 3 fix attempts`; the last regression list is in `.cartographer/last-delta.json`. Fix it by hand, or approve the change as intended (see below). Under `/cartographer:guard`, Claude lays out these two options for you.

### Intended changes (`.cartographer/allow.json`)

Guard writes this file for you. To approve a change by hand, add an entry and re-run the check:

```json
[{ "control": "Compare plans", "change": "removed" }]
```

`change` is `removed`, `renamed` or `changed`. `control` is the control's name or id as shown in the regression list. The file is run state: it is gitignored and deleted when guard finishes. Claude is instructed never to add entries to make a check pass, only for changes you asked for or approved.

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

## Reason codes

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

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `not checked (could not reach http://…)` | The app is not running and there is no `devCommand`. Start it, or set `devCommand`. |
| `not checked (Playwright is not installed…)` | Run `npm i -D @playwright/test` and `npx playwright install chromium` in the project. |
| `not checked (timeout)` | The check took longer than `timeouts.gate`. Map fewer pages, set `effects.maxPerRoute` lower, or start the dev server yourself so the gate doesn't have to. |
| Gate never runs | Claude Code was opened above the folder with `cartographer.config.json`, `gate` is `guard-only`, or the edited files are not in `uiExtensions`. |
| A regression shows on a page you didn't touch | Shared components reach several pages, so this is usually real. If the change is intended, approve it in `allow.json`, or re-baseline that route. |
| Data-driven controls flip between runs | Use `data: "har"` (the default) or `demo`. `har` does not cover data fetched on the server (RSC/SSR). |
| `env` seems to be ignored | A dev server that is already running is reused as it is. Run your own server with the same env, or stop it so Cartographer starts one. |
| Lots of `ARIA_DIFF` after a Playwright upgrade | Snapshots depend on the Playwright version. Cartographer warns instead of gating in that case. Re-capture with `/cartographer:map`. |

`scripts/run.mjs` exit codes: 0 means passed or nothing to check (no route reached, no edits), 1 means regressions, 2 means not checked (including routes that have no contract yet).

## Security and data

- **Trust.** At the end of agent turns the gate runs this repo's `devCommand` and the engine in `tests/cartographer/`. Enable Cartographer only in repos you trust.
- **Recorded data is committed.** HAR files hold API response bodies. Secret-looking headers, cookies and query params (`cookie`, `authorization`, `token`, `secret`, `session`, `csrf`, `api-key`) are redacted, and `/api/auth/` is never recorded. Response bodies are not redacted, so review them before committing, or use `data: "demo"` for apps with sensitive data.
- **Nothing is sent from mutating calls.** POST, PUT, PATCH, DELETE, beacons and keepalive requests are answered locally.
- The plugin makes no network calls of its own apart from your app's URLs.

## Limits (v0.1)

- Auto-detects Next.js App Router routes only; use `routes` for other frameworks.
- Chromium only. Click effects are probed at desktop width only.
- No screenshot or pixel comparison: it checks controls and behaviour, not looks.
- Reads made over POST (including GraphQL) get `200 {}`, so pages that load data that way show empty data in both capture and check.
- A control that was already covered at capture time hides a new, different overlay on it.
- Two Claude sessions in the same repo share one list of tracked edits.
- The hooks run in Claude Code and, experimentally, in Antigravity. Other agents can still run the CI test.
- Not yet run on a production Next.js app; v0.1 was tested on a demo site (see `docs/superpowers/notes/2026-12-18-smoke.md`).

## Development

```
npm ci
npx playwright install chromium
npm test                 # unit tests (fast)
npm run test:perf        # import-graph speed budget
npm run test:acceptance  # real Chromium against the fixture app (~10 min)
claude plugin validate .
```

To try the plugin from a checkout without installing it: `claude --plugin-dir <path-to-checkout>`. The live smoke test in real Claude sessions is described in [test/smoke/README.md](test/smoke/README.md).

| Path | What |
|---|---|
| `skills/` | `/cartographer:map` and `/cartographer:guard` |
| `hooks/` | `track.mjs` records edited UI files; `gate.mjs` runs the check on Stop and SubagentStop; `agy.mjs` adapts both to Antigravity |
| `.claude-plugin/`, `.antigravity-plugin/`, `hooks.json` | Claude Code manifests; Antigravity manifest and native hooks |
| `scripts/` | `setup.mjs`, `scope.mjs` (import graph → routes), `run.mjs` (runs and reports checks), `lib/` |
| `templates/` | the engine and Playwright config copied into user projects |
| `test/` | unit, acceptance, perf and smoke tests; the fixture app |
| `docs/` | design spec, implementation plan, research, smoke results |

## License

MIT. See [LICENSE](LICENSE).
