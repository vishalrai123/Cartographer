# Cartographer

Cartographer maps every control on your web UI (buttons, links, inputs, tabs, menus) into committed Playwright contracts. When Claude Code edits UI, a regression gate re-checks those contracts and reports exactly which controls vanished, moved or stopped working. Claude fixes the delta itself, up to 3 attempts, so redesigns don't silently break features.

## Install

```
/plugin marketplace add vishalrai123/Cartographer
/plugin install cartographer@cartographer
```

One-step form, suggested by `claude plugin validate` (Claude Code ≥ 2.1.275): `/plugin install cartographer --marketplace vishalrai123/Cartographer`

Requires Node ≥ 20.

## Quick start

Open Claude Code in, or below, the folder that holds `cartographer.config.json`.

```
/cartographer:map                         # set up, pick routes, capture contracts
/cartographer:guard redesign the pricing page with a card layout
```

`map` creates the config, installs the test engine, and captures contracts. `guard` scopes your task to the affected routes, snapshots them before any edit, lists the changes you intend (so they are allowed), then checks the result and self-heals.

## What gets committed

- `cartographer.config.json`, `playwright.cartographer.config.mjs`
- `<testDir>/` (default `tests/cartographer/`) — engine, `contracts/<slug>.json`, `*.aria.yml`, `*.har`

`.cartographer/` is run state and is gitignored.

## CI

`setup.mjs` prints this job; adjust to your project:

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

If the app is down and no `devCommand` is set, the gate reports "not checked" and never blocks. With `devCommand` set and the app not running, the gate starts the dev server itself; the first check can take a minute.

The gate runs this repo's `devCommand` and the engine under `tests/cartographer` at the end of agent turns. Enable Cartographer only in repos you trust.

## Config reference (`cartographer.config.json`)

| Key | Default | Meaning |
|---|---|---|
| `baseUrl` | `http://localhost:3000` | App URL |
| `devCommand` | `null` | Command to start the dev server if it is down |
| `env` | `{}` | Env vars for the dev command |
| `viewports` | desktop 1280×800, mobile 390×844 | Viewports captured |
| `data` | `"har"` | `har` replays recorded API; `demo` means the app runs its own demo/seed mode via `env` (nothing is recorded); `live` uses the real backend |
| `apiHosts` | `[]` | Extra hosts treated as API |
| `aria` | `"warn"` | `warn` or `gate` on ARIA diffs |
| `auth.storageState` | none | Playwright storage state file for logged-in pages |
| `effects.maxPerRoute` | `40` | Max controls probed per route |
| `effects.deny` | `delete\|remove\|pay\|purchase\|logout\|log out\|sign out` | Controls never clicked when `safeOnly` |
| `effects.safeOnly` | `false` | Skip probing denied controls |
| `timeouts.settle` / `trial` / `gate` | `10000` / `1500` / `150000` ms | Network settle cap, click probe, hook check |
| `pages` | `[]` | Routes to map (only these are re-captured) |
| `states` | `{}` | Extra states per route: `{route: [{name, steps}]}`; steps `{click}`, `{fill:{locator,value}}`, `{press}`, `{hover}` with `{role,name}`, `{testId}`, `{id}` or `{css}` |
| `routes` | `{}` | Source file → URL(s), for non-Next.js apps |
| `samples` | `{}` | Values for dynamic segments, e.g. `{"slug": "hello"}` |
| `testDir` | `tests/cartographer` | Where contracts live |
| `gate` | `"always"` | `always` gates every UI edit; `guard-only` only during `/cartographer:guard` |
| `uiExtensions` | `.tsx .jsx .ts .js .mjs .vue .svelte .astro .css .scss .sass .less .html .mdx` | Files treated as UI |

## Reason codes

| Code | Meaning |
|---|---|
| `REMOVED` | A mapped control is gone |
| `RENAMED` | Control exists with a different accessible name |
| `HIDDEN` | Control is in the DOM but not visible |
| `ZERO_SIZE` | Control has no width or height |
| `DISABLED` | Control became disabled |
| `OBSCURED` | Another element covers the control |
| `EFFECT_LOST` | Clicking no longer does anything it used to |
| `EFFECT_CHANGED` | Clicking now does something different |
| `ARIA_DIFF` | Accessibility tree differs (warn or gate) |
| `PAGE_ERROR` | Page throws or fails to load |

## Re-baselining by hand

When a change is intentional (only routes in `pages` are re-captured):

bash:

```
CARTOGRAPHER_UPDATE=1 npx playwright test -c playwright.cartographer.config.mjs --grep "<route>@"
```

PowerShell:

```
$env:CARTOGRAPHER_UPDATE='1'; npx playwright test -c playwright.cartographer.config.mjs --grep "<route>@"; Remove-Item Env:CARTOGRAPHER_UPDATE
```

## Data and secrets

- HAR response bodies are committed. Review them, or use `data: "demo"`. Secret-named headers, cookies and query params are redacted, and `/api/auth/` is never recorded.
- With `env`, run your own dev server with the same env or stop it before checks (a reused server ignores it). `har` does not cover server-side (RSC/SSR) data.

## Limits (v0.1)

- Auto-detects Next.js App Router routes only; others via `routes` config.
- No screenshot comparison.
- Effects are checked at desktop only.
- Chromium only.
- Hooks work in Claude Code only.
- POST/GraphQL reads get `200 {}` (mutating requests are never sent).
- An already-covered control can hide a new overlay.
- Two Claude sessions in one repo share the `main` run.
- Not yet dogfooded on a Next.js app.
- `--grep "<route>@"` matches by substring, so `/a@` also matches `/data@`; anchor with `--grep "^/a@"` when it matters.

## License

MIT
