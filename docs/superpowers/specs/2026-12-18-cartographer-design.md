# Cartographer: design

Date: 2026-12-18
Status: draft for review
Research behind this design: [docs/research/report.md](../../research/report.md) (notes in `docs/research/notes/`)

## 1. Intent

AI agents restyle and extend existing UIs well, but they break things they were not asked to touch: a button loses its handler, a new decorative layer covers a link, a control disappears on mobile, a test id is renamed. Nothing in the loop notices, because the agent checks only the feature it was asked to build.

Cartographer is a Claude Code plugin that makes "don't break what already works" a mechanical gate instead of a hope:

1. **Map**: before a UI change, record what the affected screens do today: which controls exist, that they can be clicked, and what clicking them does.
2. **Change**: the agent does the task with whatever design skill the user wants (impeccable, taste-skill, archify, or none).
3. **Verify and heal**: after the change, a hook re-checks the map. If something broke, the agent gets a short list of exactly what broke, fixes it without undoing the new feature, and is checked again (at most 3 times).

It is a public plugin for any project it supports (v0.1: Next.js App Router apps, and any app whose routes are listed in config), not a tool for one repo.

Every map is saved into the user's repo as an ordinary Playwright test. That way the protection lasts: each guarded change grows a regression suite that runs in CI and protects future changes, including ones made by humans. This is the "suite maker" from the original idea.

### Starting point

The original idea ("Braid", later renamed "Cartographer") had the right shape: scope narrowly, lock a contract, verify after, self-heal. Its scripts had defects that would let real regressions through or produce false alarms:

| Original | Problem | This design |
|---|---|---|
| Check that anchors exist, are visible and trial-clickable | A button whose `onClick` was removed still passes. "Preserve event handlers" was never checked | Record the **observed effect** of each control (request sent, URL change, DOM change) and re-check it |
| Fallback selector `tag:nth-of-type(idx+1)` with a page-wide index | Not how `nth-of-type` works; matches the wrong element | Role + accessible name, then test id, then id, then scoped CSS. Never positional |
| Captures bounds and text | Never compared | Compare what is captured, or don't capture it |
| One viewport, initial state only | Mobile breakage and tabs/menus/modals are invisible. StakeWake's views are tabs on one route | Desktop + mobile viewports, plus named **states** (steps to reach a tab, menu or modal) |
| Intended removals fail the gate | The agent "fixes" the feature away | Allowed changes are recorded from the prompt before the change |
| 1-hop parent/child by filename substring | "Card" matches every file; shared components reach many pages; never produces a URL | Reverse import graph walked up to route files, then route file → URL |
| Contract deleted on pass | No lasting protection | Contracts are committed and run in CI as a Playwright suite |
| `triggers:` frontmatter, `.agents/skills/` install, npm CLI | Claude Code ignores `triggers:`; that path is not in documented skill discovery; nothing enforces the loop | A real plugin: skills + hooks; a Stop hook enforces verify-and-retry |
| "< 500 tokens" contract | Never measured | The agent never reads contracts, only deltas. Budget measured in the first spike |

## 2. Goals, non-goals, anti-goals

**Goals**
- Catch the common ways agents break existing UI: control removed, hidden, covered, disabled, collapsed to zero size, lost its effect, or broken only on mobile.
- Keep the agent's context small: it reads a scope summary before and a compact delta after, never whole contracts or the whole repo.
- Leave a lasting, standard Playwright suite in the user's repo that runs without the plugin.
- Enforce the loop with hooks, so it holds even when the agent forgets.
- Work on Windows, macOS and Linux (all hook and script code is Node, no bash).

**Non-goals (v1)**
- Pixel and screenshot comparison as a default gate (it fails on fonts and OS differences on developer machines; see section 4). Opt-in later.
- Multi-step business flows ("sign up, add to cart, pay"). Cartographer checks one control at a time. Full journeys belong to the project's own E2E tests.
- Testing the backend. Mutating requests are stubbed (section 5.4).
- Server-rendered template stacks (JSP, Thymeleaf, Django). The design leaves room for them (route map by config), but v1 targets JS frontends.
- Running in Cursor, Codex or Windsurf. Skills follow the open Agent Skills format so they can be copied later; hooks are Claude Code only.

**Anti-goals (failure even if it "works")**
- A gate that cries wolf. If it flakes, users turn it off. Every check must be deterministic on a local machine.
- A gate that undoes the feature the user asked for.
- Capture that clicks "Delete" or "Pay" against a real backend.
- Silently re-baselining a contract to make a failure go away.
- Reading the whole repository to decide scope.

## 3. Constraints

- **Claude Code plugin format.** Only `name` is required in `.claude-plugin/plugin.json`. Skills, hooks and scripts live at the plugin root. Skills are namespaced (`/cartographer:<skill>`). There is no `triggers:` field; trigger phrasing goes in `description`. Plugin paths come from `${CLAUDE_PLUGIN_ROOT}`, but those variables are not set in the environment of Bash commands Claude runs, so the skill body passes resolved paths as arguments.
- **Stop hook limits.** Claude Code ends a turn after 8 consecutive stop-hook continuations. Cartographer keeps its own retry counter (max 3) in a run-state file. It does not rely on `stop_hook_active`, which would allow only one retry.
- **Playwright.** The project's own `@playwright/test` is used, so CI and the plugin run the same version. Aria snapshot output changes between Playwright versions (1.65, 1.66), so contracts record the version that made them. A version change means re-capture, not a failure.
- **`click({ trial: true })` defaults to no timeout.** Always pass an explicit timeout (1500 ms). Playwright doesn't document the error text, so failures are classified by Cartographer's own checks, not by matching error messages.
- **Node ≥ 18** on the user's machine (needed for Playwright anyway).
- **Plugins install without `npm install`.** The plugin cannot rely on its own `node_modules`. Everything it runs comes from Node built-ins or from the user's project (`@playwright/test`, `typescript`).
- **Deterministic data.** A gate on live data flakes. Every check runs against recorded or demo data (section 5.4).
- **Subagents.** Many users (including this one) have subagents do the edits. The gate must check the agent that made the edit, so that agent fixes its own breakage.

## 4. Approaches considered

**A. Ephemeral guard (the original idea, fixed).** Capture a contract per task, verify, delete. Cheapest to build. Protects only the current change, and every task starts from nothing. Rejected as the end state, but its loop is reused inside B.

**B. Lasting contract suite + hook-enforced gate (chosen).** Contracts are committed data files plus one stable runner spec. The per-task guard is the same suite run on just the affected routes. It costs more to build (setup, runner spec, re-baseline flow), but every guarded change leaves protection behind, CI runs it for free, and it fits the original request for a *suite maker*.

**C. Visual regression (screenshots, or a SaaS like Chromatic or Percy).** Good at "it looks different", bad at "it stopped working", and noisy exactly when the user asked for a restyle. Baselines drift across OS and fonts unless they're generated in Docker. Paid services don't fit a local agent loop, and the main free option (Lost Pixel) was archived in April 2026. Kept as an opt-in, later layer on top of B.

Also considered and deferred: mapping DOM nodes back to source files at runtime (via JSX location plugins). It would give exact component scoping, but needs build plugin changes in the user's app.

**Choice: B.** The user handed over the how and asked for the best version; B is the only option that turns each guarded change into lasting protection.

## 5. Design

### 5.1 What the user sees

```
/cartographer:map                      first run: set up + map the routes you pick
/cartographer:map /pricing             map or refresh one route
/cartographer:guard <task>             the guarded change loop
```

Typical guarded run:

```
> /cartographer:guard Restyle the holdings table with impeccable, add a sector filter

Cartographer: scope = HoldingsView.tsx → route / (state "holdings"), 2 viewports
  locked: 23 controls, 9 with recorded effects. Allowed changes: none.
... agent does the work with impeccable ...
[Stop hook] 2 regressions on / [holdings, mobile]:
  OBSCURED  button "Refresh"         covered by div.filter-panel
  EFFECT_LOST button "Sort by P&L"   expected DOM change in table, none
... agent fixes both, keeps the filter ...
[Stop hook] passed. Contract updated: +3 controls (sector filter). 
```

### 5.2 Files in the user's repo

```
cartographer.config.json           committed   baseUrl, devCommand, env, viewports, auth, route overrides, states
playwright.cartographer.config.ts  committed   generated: webServer (devCommand + env), projects per viewport
tests/cartographer/
  cartographer.spec.ts             committed   the engine: check mode + update mode (copied from the plugin, versioned)
  contracts/<route>@<state>.json   committed   controls + effects for desktop and mobile
  contracts/<route>@<state>.<vp>.aria.yml   committed   partial aria snapshot of the page
  contracts/<route>@<state>.har    committed   recorded GET responses (when data = "har")
.cartographer/                     gitignored  run state: run.json, scope cache, last-delta.json, lock
```

**The spec file is the engine.** `cartographer.spec.ts` holds both capture and check logic in one self-contained file with no dependency on the plugin:

- `npx playwright test -c playwright.cartographer.config.ts` checks every contract (one test per route × state × viewport). That's what CI runs.
- `CARTOGRAPHER_UPDATE=1 npx playwright test -c playwright.cartographer.config.ts --grep "<route>"` re-captures contracts. That's how a human re-baselines after an intended change, with no Claude Code involved.

The plugin's scripts are thin wrappers that run this spec and summarize the output for the agent. There's one implementation of capture and check, and the plugin and CI can't drift apart.

`map` prints a ready-to-paste GitHub Actions job (install, `npx playwright install chromium`, run the config) but does not write CI files unasked.

### 5.3 The contract

One JSON file per route and state, covering both viewports:

```json
{
  "route": "/", "state": "holdings",
  "steps": [{ "click": { "role": "tab", "name": "Holdings" } }],
  "playwright": "1.66.0",
  "viewports": ["desktop", "mobile"],
  "controls": [
    { "id": "refresh", "locator": { "role": "button", "name": "Refresh" },
      "viewports": ["desktop", "mobile"],
      "effect": { "kind": "request", "method": "GET", "url": "/api/holdings" } },
    { "id": "sort-pnl", "locator": { "role": "button", "name": "Sort by P&L" },
      "effect": { "kind": "dom", "target": { "role": "table" }, "change": "children" } },
    { "id": "about", "locator": { "role": "link", "name": "About" },
      "effect": { "kind": "href", "value": "/about" } }
  ]
}
```

- **Controls:** buttons, links, inputs, selects, textareas, `role=button|tab|menuitem|checkbox|switch`, and anything with `data-testid`. Hidden-on-load controls are covered by states, not by capturing invisible nodes.
- **Locator order:** role + accessible name → `data-testid` → `id` → short scoped CSS. A control with none of these is recorded with `"weak": true` and reported as a warning. Its pass/fail result doesn't gate (it can't be re-found reliably).
- **Effect** (captured once, then re-checked), from most to least stable:
  - `href` for links: read the attribute, no click.
  - `request`: method + URL pattern of the first request fired within 1 s of clicking.
  - `url`: navigation happened (path only).
  - `dom`: a dialog opened, a region's children changed, `aria-expanded` flipped.
  - `none`: nothing observable. Recorded honestly and checked only for presence and reachability.
- **Aria file:** a partial `toMatchAriaSnapshot` template of the page, so additions pass and removals or renames fail.

### 5.4 Capture (`map`)

1. Ensure the dev server is up: reuse `baseUrl` if it responds, otherwise start `devCommand` and wait for the URL (the same pattern as Playwright's `webServer`).
2. For each route × state × viewport: open, run the state's `steps`, and wait for the page to settle (no pending requests for 500 ms, capped at 10 s; not `networkidle`, which hangs on polling apps).
3. Collect controls and the aria snapshot.
4. **Effect probing, safely:** `page.route('**/*')` lets GET through and **fulfills every non-GET with an empty 200 without sending it**, while recording method and URL. Each button is clicked on a fresh page in the same state, at most `effects.maxPerRoute` (default 40). Links are read, not clicked. Controls whose name matches a deny pattern (`delete|remove|pay|purchase|logout|sign out`, configurable) are probed only under the stub, which is already the default. The deny list adds a second guard: it skips them entirely if `effects.safeOnly` is set.
5. **States:** on first `map` the agent proposes states from the aria snapshot (tabs, menu buttons, dialog triggers) and writes them to config for the user to confirm. That's how StakeWake's Holdings, Ideas and History tabs get covered on a single route.
6. **Auth:** `auth.storageState` path in config (a Playwright standard) for cookie or localStorage sessions. Apps whose login lives only in memory (StakeWake's Google OAuth token) use demo mode instead.
7. **Deterministic data** (`data` in config):
   - `"har"` (default): at capture, same-origin and listed API hosts' GET responses are recorded with Playwright's `routeFromHAR(..., { update: true })` into the contract's `.har`. Check mode replays them (`notFound: "fallback"` for static assets). It's built into Playwright, so little code. A contract whose HAR is older than the code it records is refreshed by update mode like any other contract.
   - `"demo"`: the app has its own fixed data mode, switched on by `env` for the dev command (StakeWake: `NEXT_PUBLIC_DEMO_MODE=true`). No HAR is recorded.
   - `"live"`: allowed, with a warning that the gate may flake.

### 5.5 Scope (`guard`, step 1)

Scope comes from the task text and from what the agent edits:

1. **Before the change:** the agent names the target component(s); it is an LLM and better at this than keyword matching. `scope.mjs <files…>` walks the **reverse import graph** up to route files. The graph is built with the **project's own TypeScript** (`ts.preProcessFile` lists imports including dynamic `import()`; `ts.resolveModuleName` with the project's tsconfig resolves `paths` aliases and barrels). That adds no dependency and resolves exactly as the project's compiler does. JS-only projects without `typescript` fall back to relative-path resolution. The graph is cached in `.cartographer/` and invalidated by file mtimes. Barrels over-approximate scope, and that is accepted. The walk continues and maps route files to URLs. v1 handles the Next.js App Router (route groups dropped, dynamic segments filled from `generateStaticParams` or config samples), plus a `routes` override map in config for anything else.
2. **During the change:** a `PostToolUse` hook on `Edit|Write` appends every edited file to `.cartographer/run.json`. At the Stop gate, scope is recomputed from the **files actually edited**, so an agent that wanders into a shared component gets the wider check automatically.
3. Routes in scope that have no contract yet are captured **before** the first edit (the skill does this in step 1). Contracts are the "before" picture, so they must exist before the change starts.

Output to the agent: at most ~10 lines (target files, routes × states, control counts, allowed changes).

### 5.6 Allowed changes

Before editing, the guard skill extracts intended removals or renames from the task ("replace the export button with a menu") and writes them to `run.json`:

```json
"allow": [{ "control": "export", "change": "removed" }, { "control": "sort-pnl", "change": "renamed" }]
```

It shows them to the user in the one-line scope summary. The gate ignores allowed changes. Anything else that disappears is a regression. **The gate never edits a contract to make a failure pass.**

### 5.7 Verify and heal

- **Gate:** a `Stop` hook. If `run.json` shows edited UI files, it runs the runner spec for the routes in scope (`npx playwright test tests/cartographer --grep …` with the JSON reporter) and converts the results into a delta:

```json
{ "status": "FAILED", "attempt": 1, "of": 3, "regressions": [
  { "route": "/", "state": "holdings", "vp": "mobile", "control": "refresh",
    "reason": "OBSCURED", "detail": "covered by div.filter-panel" } ] }
```

- **Reason codes (fixed set):** `REMOVED`, `RENAMED` (aria diff shows the same role with a different name), `HIDDEN`, `ZERO_SIZE`, `DISABLED`, `OBSCURED` (determined with `elementFromPoint` at the control's center, which also names the covering element), `EFFECT_LOST`, `EFFECT_CHANGED`, `ARIA_DIFF` (only the differing lines), `PAGE_ERROR` (uncaught exception or failed navigation).
- **On failure:** the hook returns `{"decision":"block","reason":<delta>}` and the agent must fix it. Retries are counted in `run.json`. After the 3rd failure, the hook lets the turn end and the skill's final message lists what is still broken, with two options: fix by hand, or approve it as an intended change (which adds it to `allow`).
- **On pass:** controls that are new and not in `allow` are added to the contract (re-capture of the scoped routes), and the aria file is refreshed. The suite grows. The diff is in plain files the user reviews in their commit.
- **Which agent is gated:** edits are tracked per agent: PostToolUse records the `session_id` and the subagent id when the hook input carries one (to confirm in spike 2). A subagent that edited UI files is gated at its own `SubagentStop`, so it fixes its own breakage. The main session is gated at `Stop` only for edits it made itself. Run state is one file per agent (`.cartographer/run-<agent>.json`), and verification is serialized by a lock file, so parallel subagents never share a dev server check at the same moment.
- **Time budget:** target ≤ 30 s for a typical gate. Only routes × states in scope are checked; presence, reachability and aria run at both viewports, but effects are re-checked at desktop only (a lost handler is viewport-independent); tests run with Playwright workers in parallel. The hook timeout is 180 s. If a gate exceeds it, it reports "not checked (timeout)" rather than blocking.
- **Dev server down:** the hook doesn't block. It adds a one-line note ("Cartographer could not reach http://localhost:3000; regressions not checked") so the gap is visible, never silent.
- **Outside `/cartographer:guard`:** if the project has a `cartographer.config.json` and the agent edits a file whose routes have contracts, the PostToolUse hook opens a run automatically and the Stop gate applies. That's what makes direct `/impeccable polish` calls safe too. Config switch: `"gate": "always" | "guard-only"` (default `always`).

### 5.8 The plugin repo

```
cartographer/
  .claude-plugin/plugin.json          name, version, description, hooks
  .claude-plugin/marketplace.json     repo is its own marketplace (source "./")
  skills/
    guard/SKILL.md                    the guarded change loop (5.5–5.7)
    map/SKILL.md                      setup + capture + state proposals (5.4)
  hooks/
    hooks.json                        PostToolUse Edit|Write → track.mjs; Stop + SubagentStop → gate.mjs (timeout 180s)
    track.mjs                         records edited files per agent; no browser
    gate.mjs                          runs verify, returns block/pass
  scripts/
    scope.mjs                         5.5 (uses the project's typescript)
    run.mjs                           runs the spec in check or update mode, emits the compact delta/summary
    setup.mjs                         writes config, playwright.cartographer.config.ts, copies the spec, .gitignore line
  templates/
    cartographer.spec.ts              the engine (5.2–5.4, 5.7 checks), copied into the user's repo
    playwright.cartographer.config.ts
  test/
    fixture-app/                      tiny multi-route static app with a shared component and tabs, served by node:http
    *.test.mjs                        node:test acceptance tests (5.9)
  docs/
  README.md
```

Dependencies: none of the plugin's own. Playwright and TypeScript come from the user's project; `map` offers to add `@playwright/test` as a devDependency if it's missing, and asks first. When a spec template version changes, `map` updates the copy in the repo and says so.

### 5.9 How we know it works

An acceptance suite over a fixture app with one scripted regression per case. Each case must be reported with the right reason code, and the intended-change cases must pass:

| Case | Expected |
|---|---|
| Remove a button | `REMOVED` |
| Rename its label | `RENAMED` |
| Remove its click handler | `EFFECT_LOST` |
| Change the endpoint it calls | `EFFECT_CHANGED` |
| Add a transparent full-width overlay | `OBSCURED`, names the overlay |
| `display:none` under 480px | `HIDDEN` on mobile only |
| Throw in a render path | `PAGE_ERROR` |
| Remove a button that is in `allow` | pass |
| Add new controls | pass; contract grows |
| Run the same capture twice | identical contract (no flake) |
| Click a "Delete" control during capture | no non-GET request leaves the browser |
| Edit a shared component used by 2 routes | both routes checked |
| Edit in a subagent | that subagent is blocked and fixes; the main session is not |
| Human re-baseline with `CARTOGRAPHER_UPDATE=1` | contract updated without the plugin |
| Replay with HAR while the "backend" is down | checks still pass |

Plus `claude plugin validate --strict` in CI, and two dogfood runs: the StakeWake site (one route, three tab states, demo data) and one public multi-route Next.js App Router app (for scope and dynamic segments).

## 6. Spikes before the build

Three things the research could not settle. Each is a short, throwaway experiment, done first:

1. **Delta and summary size** on the StakeWake site: confirm the agent-facing text stays under ~300 tokens for a typical failure.
2. **Stop and SubagentStop loop:** confirm `decision: block` with our own counter gives 3 retries and then stops cleanly, on Windows. Confirm which fields identify a subagent in PostToolUse and SubagentStop input, and that a SubagentStop block makes the subagent (not the coordinator) continue.
3. **Graph speed** with the project's TypeScript on a public ~2k-file Next.js repo (cold and cached). Target: under 5 s cold, under 1 s cached.
4. **HAR replay** on StakeWake (Google Sheets fetches) and the public app: confirm replay makes two check runs identical.

## 7. Roadmap

- **v0.1:** everything in section 5 for the Next.js App Router plus config route overrides; desktop and mobile viewports; states; effects; the Stop gate; the acceptance suite.
- **v0.2:** React Router (file routes and config routes) and plain Vite SPAs; route discovery for more frameworks.
- **v0.3:** scoped accessibility check (`@axe-core/playwright`, only new violations in scope).
- **v0.4:** opt-in screenshot layer for restyles, with Docker baselines.
- **v0.5:** export the skills for other agents (Codex, Cursor) without hooks.

## 8. Calls made in this design (check these)

These are my choices, not decisions the user made:

1. Lasting committed suite (B) over an ephemeral guard.
2. Command names `/cartographer:map` and `/cartographer:guard` instead of `/ui-new-feature-regression` (plugin skills are namespaced anyway, which makes the old name very long).
3. The gate is **always on** by default once a project has a config, not only inside `/cartographer:guard`.
4. Mutating requests are stubbed during capture and verify. Cartographer never hits a real backend with POST, PUT, PATCH or DELETE.
5. Screenshots are out of v1.
6. Next.js App Router is the first framework (StakeWake uses it); others go through config overrides until v0.2.
7. The project's own Playwright, not a copy bundled in the plugin.
8. Plugin name `cartographer`, repo `cartographer`. No npm package in v1.
9. Public plugin, not StakeWake-only; a second, public Next.js app is used for dogfooding scope.
10. Data is recorded and replayed (HAR) by default, so checks are deterministic; demo mode and live are config options.
11. The committed spec is the engine and has its own update mode, so humans can re-baseline without Claude Code.
12. The agent that made the edit is the one gated (`SubagentStop` for subagents).
13. The project's TypeScript builds the import graph; no dependency-cruiser.
14. Gate time target ≤ 30 s; effects re-checked at desktop only.

## 8a. Amendments made while planning (2026-12-18)

These change the details above; where they conflict, the amendment wins.

1. **Engine language and layout.** The engine is plain ESM JavaScript, not TypeScript, so a copied file can never break the user's `tsc` or type-check. It's a small folder rather than one file: `tests/cartographer/cartographer.contracts.mjs` (the Playwright test file) plus `tests/cartographer/engine/*.mjs`. The test file is deliberately **not** named `*.spec.*`, so the user's own Playwright config never picks it up. The generated config is `playwright.cartographer.config.mjs`.
2. **Aria comparison warns by default** (`aria: "warn"`, configurable to `"gate"`). Restyles legitimately change text, and control-level checks already catch removed and renamed controls.
3. **The Stop/SubagentStop hook only checks; it never writes contracts.** Contracts grow at the end of `/cartographer:guard`, which re-captures the scoped routes after a pass, and through `/cartographer:map`. A passing hook mentions how many new controls are not yet locked.
4. **Allowed changes are one shared file**, `.cartographer/allow.json`, written by `/cartographer:guard` and cleared when it ends, so they apply to whichever agent (main or subagent) does the edit. Allow filtering happens in the plugin, never in CI.
5. **Dynamic route samples come from `samples` in config** in v0.1. Reading `generateStaticParams` moves to v0.2. A dynamic route without a sample is skipped with a warning.
6. **Layouts and unmapped files.** A Next.js `layout.*` file maps to every page under it. A UI file that edits reached no route through the graph (for example a global stylesheet that isn't imported) widens scope to every existing contract.
7. **Visibility reasons** are classified in the page: `display:none`/`visibility:hidden`/`hidden` → `HIDDEN`; a zero-area box → `ZERO_SIZE`; covered at the center point (`elementFromPoint`) → `OBSCURED`, naming the covering element.

## 9. Left to the builder

- Exact settle heuristic and timeouts (start with the numbers above; tune on StakeWake).
- Locator scoring details and the `weak` threshold.
- How `scope.mjs` caches the graph.
- Runner spec internals, as long as it stays one self-contained file with no dependency on the plugin.
