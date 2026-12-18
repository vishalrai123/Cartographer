# Cartographer v0.1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the Cartographer Claude Code plugin: map a UI's controls and their effects into committed Playwright contracts, and gate every agent UI edit against them with a self-heal loop.

**Architecture:** The plugin (skills + hooks + thin Node scripts) orchestrates; the real capture/check engine is a set of plain `.mjs` files copied into the user's repo and run by the user's own `@playwright/test`, so CI runs the same code without the plugin. Scope comes from a reverse import graph built with the project's own TypeScript (regex fallback). Hooks track edits per agent and run the check at `Stop`/`SubagentStop`.

**Tech Stack:** Node ≥ 18 ESM (`.mjs`), Node built-ins only at runtime; `@playwright/test` 1.66.x and `typescript` 5.x resolved from the user's project; `node:test` for plugin unit tests; Playwright for acceptance tests.

**Spec:** [docs/superpowers/specs/2026-12-18-cartographer-design.md](../specs/2026-12-18-cartographer-design.md). Read sections 5 and 8a before any task.

## Global Constraints

- Runtime code uses **Node built-ins only**. `@playwright/test` and `typescript` are loaded from the **user's project** via `createRequire(path.join(root, 'package.json'))`. Plugin `devDependencies` are for this repo's tests only.
- All code is ESM `.mjs`. No TypeScript sources. No bash; everything must run on Windows, macOS, Linux. Spawn child processes with `process.execPath` and argument arrays, never `shell: true`.
- Paths in contracts, config and run state are **POSIX, relative to the project root**. Normalize every incoming path (`C:\\x\\y`, mixed slashes, drive-letter case) with one helper `toRel(root, p)`.
- Reason codes, exactly: `REMOVED`, `RENAMED`, `HIDDEN`, `ZERO_SIZE`, `DISABLED`, `OBSCURED`, `EFFECT_LOST`, `EFFECT_CHANGED`, `ARIA_DIFF`, `PAGE_ERROR`.
- Max self-heal attempts: **3**. Hook timeout: **180 s**; check run timeout inside the hook: `timeouts.gate` default **150000 ms**. Trial/probe click timeout **1500 ms**. Settle: no in-flight fetch/xhr for **500 ms**, capped at `timeouts.settle` **10000 ms**. Effect observation window after click: **1000 ms**.
- Viewports default: `desktop` 1280×800, `mobile` 390×844. Effects are probed and checked at **desktop only**.
- Mutating requests (any method other than GET/HEAD/OPTIONS) are **always fulfilled locally with `200 {}`** and never reach the network, in both capture and check.
- Default effect deny pattern: `delete|remove|pay|purchase|logout|log out|sign out` (case-insensitive); only skips probing when `effects.safeOnly` is true. `effects.maxPerRoute` default **40**.
- File names in the user's repo: `cartographer.config.json`, `playwright.cartographer.config.mjs`, `<testDir>/cartographer.contracts.mjs`, `<testDir>/engine/*.mjs`, `<testDir>/contracts/<slug>.json`, `<testDir>/contracts/<slug>.<viewport>.aria.yml`, `<testDir>/contracts/<slug>.<viewport>.har`; `testDir` default `tests/cartographer`. Run state lives in `.cartographer/` (gitignored).
- Test title of a contract test is exactly `<route>@<state>` (e.g. `/pricing@default`). Default state name: `default`.
- Hooks must exit 0 and print nothing within **200 ms** when the project has no `cartographer.config.json`.
- Engine files start with the line `// cartographer-engine 0.1.0` (setup compares it to decide whether to update the copy).
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Windows paths** — a hook receives `tool_input.file_path` like `C:\\Users\\a b\\proj\\src\\x.tsx` while config `routes` keys are `src/x.tsx`; they must match. Pinned in Task 2 (`toRel`) and Task 7 (track hook test).
2. **Projects without Cartographer** — the hooks run in every project the user opens; without `cartographer.config.json` they must exit 0 silently and fast. Pinned in Task 7.
3. **Dev server down and no `devCommand`** — the gate must report "not checked" and never block. Pinned in Task 6.
4. **Spaces in paths** — the user's real workspace path contains a space; spawning Playwright and reading files must work there. Acceptance fixtures run under `test/.tmp/with space/`. Pinned in Tasks 5 and 6.
5. **Special characters in routes and control names** (`Sort by P&L`, `Save (draft)`, `/blog/[slug]`) — slugs, target passing and messages must survive them. Pinned in Task 2 (`slug`), Task 4 (`formatFailure`) and Task 6 (targets env round-trip).

---

### Task 1: Repository scaffold and plugin manifest

**Files:**
- Create: `package.json`, `.gitattributes`, `.gitignore`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.github/workflows/ci.yml`, `test/unit/manifest.test.mjs`

**Interfaces:**
- Produces: `npm test` = `node --test test/unit/` ; `npm run test:acceptance` = `node --test test/acceptance/` ; plugin name `cartographer`, version `0.1.0`.

- [ ] **Step 1: Write the failing test** `test/unit/manifest.test.mjs`: reads `.claude-plugin/plugin.json` and asserts `name === 'cartographer'`, `version === '0.1.0'`, a non-empty `description`; reads `.claude-plugin/marketplace.json` and asserts `name === 'cartographer'` and `plugins[0]` is `{ name: 'cartographer', source: './' }` (other fields allowed).
- [ ] **Step 2: Run** `node --test test/unit/` → FAIL (files missing).
- [ ] **Step 3: Create the files.**
  - `package.json`: `"name": "cartographer"`, `"private": true`, `"type": "module"`, `"engines": {"node": ">=18"}`, scripts `test`, `test:acceptance` as above, devDependencies `@playwright/test` `1.66.1` (exact) and `typescript` `^5.8.0`.
  - `.gitattributes`: `* text=auto eol=lf`.
  - `.gitignore`: `node_modules/`, `test/.tmp/`, `.cartographer/`, `test-results/`, `playwright-report/`.
  - `plugin.json`: name, version, description ("Map what your UI does and stop AI edits from breaking it: committed Playwright contracts plus a self-healing regression gate."), author `{ "name": "vishalrai123" }`, `"repository": "https://github.com/vishalrai123/Cartographer"`, `"license": "MIT"`. Hooks come from the default `hooks/hooks.json` (Task 7); do not list them here.
  - `marketplace.json`: `name: "cartographer"`, `owner: { name: "vishalrai123" }`, one plugin entry with `source: "./"` and the same description.
  - `ci.yml`: on push/PR; ubuntu-latest and windows-latest matrix; Node 22; `npm ci`; `npx playwright install --with-deps chromium` (Linux) / `npx playwright install chromium` (Windows); `npm test`; `npm run test:acceptance`.
- [ ] **Step 4: Run** `npm install` then `npm test` → PASS. Run `claude plugin validate .` → no errors (record the output in the commit message body if it warns).
- [ ] **Step 5: Commit** `chore: scaffold plugin manifest, marketplace and CI`.

---

### Task 2: Config, paths and run state library

**Files:**
- Create: `scripts/lib/config.mjs`, `scripts/lib/state.mjs`, `test/unit/config.test.mjs`, `test/unit/state.test.mjs`

**Interfaces:**
- Produces (`scripts/lib/config.mjs`):
  - `CONFIG_FILE = 'cartographer.config.json'`
  - `findProjectRoot(startPath: string) -> string|null` — walks up from a file or dir to the first dir containing `cartographer.config.json`.
  - `loadConfig(root: string) -> Config` — parses the file and fills plugin-side defaults: `{ baseUrl: 'http://localhost:3000', devCommand: null, testDir: 'tests/cartographer', gate: 'always', pages: [], routes: {}, samples: {}, states: {}, uiExtensions: ['.tsx','.jsx','.ts','.js','.mjs','.vue','.svelte','.astro','.css','.scss','.sass','.less','.html','.mdx'], timeouts: { gate: 150000 } }`. Throws `ConfigError` with message `cartographer.config.json: <reason>` on invalid JSON.
  - `toRel(root: string, p: string) -> string|null` — POSIX path relative to root; `null` if outside root. Case-insensitive drive letter on Windows.
  - `slug(route: string, state: string) -> string` — `/`→`root`; other routes: strip leading `/`, replace `/` with `_`, replace any char outside `[A-Za-z0-9_-]` with `-`; then `@<state>`. Examples: `('/', 'default') -> 'root@default'`, `('/blog/[slug]', 'holdings') -> 'blog_-slug-@holdings'`.
  - `isUiFile(config, rel: string) -> boolean` — extension in `uiExtensions` and not under `testDir`, `.cartographer/`, `node_modules/`.
- Produces (`scripts/lib/state.mjs`), all under `<root>/.cartographer/`:
  - `readRun(root, agentKey) -> Run|null`, `writeRun(root, agentKey, run: Run) -> void`, `clearRun(root, agentKey) -> void`; file `run-<agentKey>.json`; `agentKey` sanitized to `[A-Za-z0-9_-]`.
  - `Run = { agent: string, files: string[] /* rel, deduped */, attempts: number, notified: boolean, startedAt: string }`
  - `addFile(root, agentKey, rel) -> Run` — creates the run if missing.
  - `readAllow(root) -> Allow[]`, `writeAllow(root, allow: Allow[])`, `clearAllow(root)`; file `allow.json`. `Allow = { control: string, change: 'removed'|'renamed'|'changed', route?: string }`.
  - `withLock(root, fn: () => Promise<T>, { waitMs = 120000, staleMs = 300000 }) -> Promise<T | { locked: true }>` — lock file `gate.lock` created with `fs.openSync(…, 'wx')`; a lock older than `staleMs` is removed; returns `{ locked: true }` if still busy after `waitMs`.
  - `writeLastDelta(root, text)`.

- [ ] **Step 1: Write failing tests.**
  - `config.test.mjs`: `findProjectRoot` from a nested file in a temp dir finds the root, returns `null` without config; `loadConfig` fills every default above and keeps user values; invalid JSON throws `ConfigError` mentioning `cartographer.config.json`; `toRel` cases: `('C:\\a b\\p', 'c:\\a b\\p\\src\\X.tsx') -> 'src/X.tsx'` (run only on win32), `('/r', '/r/src/x.tsx') -> 'src/x.tsx'`, outside root → `null`; `slug` examples above plus `('/pricing', 'default') -> 'pricing@default'`; `isUiFile` true for `src/a.tsx`, false for `tests/cartographer/x.mjs`, `README.md`.
  - `state.test.mjs`: `addFile` twice with the same path keeps one entry; `agentKey` `'a/../b'` cannot escape `.cartographer/`; allow round-trip; `withLock` runs two concurrent callers sequentially (assert non-overlap via timestamps) and removes a stale lock; second caller with `waitMs: 50` while held returns `{ locked: true }`.
- [ ] **Step 2: Run** `node --test test/unit/` → new tests FAIL.
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run** `node --test test/unit/` → PASS.
- [ ] **Step 5: Commit** `feat: config, path and run-state library`.

---

### Task 3: Scope — import graph, route entries, blast radius

**Files:**
- Create: `scripts/lib/graph.mjs`, `scripts/lib/routes.mjs`, `scripts/scope.mjs`, `test/fixtures/next-app/**` (source files only, no install), `test/unit/scope.test.mjs`

**Interfaces:**
- Consumes: Task 2 `loadConfig`, `toRel`, `isUiFile`.
- Produces:
  - `graph.mjs`: `buildGraph(root, { ts?: object|null }) -> { importers: Map<string, Set<string>>, files: string[] }` (rel paths). `ts` defaults to the project's `typescript` via `createRequire`, or `null` if absent or if `ts.preProcessFile` is not a function (TS 7). With `ts`: `ts.preProcessFile(text, true, true)` for specifiers, `ts.resolveModuleName` with options from the project `tsconfig.json`/`jsconfig.json` (`ts.readConfigFile` + `ts.parseJsonConfigFileContent`). Relative specifiers are first resolved by hand (exact file, then extensions `.tsx .ts .jsx .js .mjs .vue .svelte .css .scss`, then `index.*`) so CSS and assets resolve too. Without `ts`: regex scan (`import … from '…'`, `import '…'`, `import('…')`, `require('…')`, `export … from '…'`) plus `compilerOptions.baseUrl`/`paths` read from tsconfig (JSON with comments and trailing commas stripped; follow relative `extends`). Walk skips `node_modules`, `.git`, `.next`, `dist`, `build`, `out`, `coverage`, `.cartographer`, `testDir`. Cache in `.cartographer/graph.json` keyed by rel path → `{ mtimeMs, deps: string[] }`; unchanged files are not re-parsed.
  - `routes.mjs`: `routeEntries(root, config) -> Map<string, string[]>` (rel file → URLs). Next.js App Router auto-detection under `app/` or `src/app/`: `page.(tsx|jsx|ts|js|mdx)` → URL from its folder (drop `(group)` segments and `@slot` segments; `[x]`, `[...x]`, `[[...x]]` filled from `config.samples[x]`; a route with an unfilled segment is omitted and reported in `warnings`); `layout.*` → every page URL under its folder. `config.routes` entries (`"src/home.js": ["/"]` or a string) are merged on top. Also `listRoutes(root, config) -> { routes: string[], warnings: string[] }`.
  - `scope.mjs`: `computeScope(root, relFiles: string[], config, { ts }?) -> { targets: {route, state}[], routes: string[], unmappedUi: string[], missingContracts: {route,state}[], warnings: string[] }`. BFS over `importers` from each file, stopping at route-entry files; states for a route = `['default', ...(config.states[route] ?? []).map(s => s.name)]`; if any UI file is unmapped, targets = every existing contract (read `<testDir>/contracts/*.json` → `route`, `state`). `missingContracts` = targets without a contract file. CLI: `node scope.mjs --root <dir> [--list-routes] [files…]` prints the JSON result.
- Fixture `test/fixtures/next-app/`: `tsconfig.json` with `"paths": {"@/*": ["./src/*"]}`; `src/app/layout.tsx` (imports `./globals.css`), `src/app/page.tsx`, `src/app/(marketing)/pricing/page.tsx`, `src/app/blog/[slug]/page.tsx`, `src/app/dash/page.tsx` (uses `import('@/components/Chart')`), `src/components/Button.tsx`, `src/components/index.ts` (barrel re-exporting Button), `src/components/Chart.tsx`, `src/components/PricingCard.tsx` (imports `./Button`), `src/app/globals.css`; `cartographer.config.json` with `samples: { slug: "hello" }`, `states: { "/": [{ "name": "holdings", "steps": [] }] }`.

- [ ] **Step 1: Write failing tests** in `scope.test.mjs` (run each graph test twice: with the repo's dev `typescript` and with `ts: null`):
  - `listRoutes` → exactly `['/', '/blog/hello', '/dash', '/pricing']` (sorted).
  - Editing `src/components/Button.tsx` (imported by `PricingCard` directly and by `page.tsx` through the `@/components` barrel) → routes include `/pricing` and `/`.
  - Editing `src/components/Chart.tsx` (dynamic import) → routes `['/dash']`.
  - Editing `src/app/globals.css` → all four routes (via layout).
  - `/` targets include both `{route:'/',state:'default'}` and `{route:'/',state:'holdings'}`.
  - Editing a UI file nothing imports (`src/orphan.css`) with two contract files present → targets equal those two contracts, `unmappedUi` lists it.
  - `blog/[slug]` without a sample → omitted, warning mentions `[slug]`.
  - Second `buildGraph` call with no file changes re-parses 0 files (expose a `stats.parsed` count on the result).
  - Speed: generate 2000 files (chain of imports) under `test/.tmp/graph-speed/`; cold `buildGraph` < 5000 ms, cached < 1000 ms.
- [ ] **Step 2: Run** `node --test test/unit/scope.test.mjs` → FAIL.
- [ ] **Step 3: Implement** `graph.mjs`, `routes.mjs`, `scope.mjs`.
- [ ] **Step 4: Run** → PASS (both `ts` modes).
- [ ] **Step 5: Commit** `feat: scope via reverse import graph and route entries`.

---

### Task 4: Engine — pure logic (locators, diffing, effects comparison)

**Files:**
- Create: `templates/engine/contract.mjs`, `templates/engine/classify.mjs`, `test/unit/engine-pure.test.mjs`

**Interfaces:**
- Produces (`templates/engine/contract.mjs`):
  - Types (JSDoc): `LocatorSpec = {role, name} | {testId} | {id} | {css}`; `Control = { id, locator: LocatorSpec, hints: { testId?, id?, css?, role?, name? }, weak?: true, viewports: string[], disabled?: true, effect: Effect }`; `Effect = {kind:'href', value} | {kind:'request', method, url} | {kind:'url', value} | {kind:'dom', change:'dialog'|'expanded'|'mutation'} | {kind:'none'} | {kind:'skipped', why}`; `Contract = { route, state, steps, playwright, engine: '0.1.0', viewports: string[], pageErrors: string[], controls: Control[] }`.
  - `controlId(raw, taken: Set<string>) -> string` — kebab-case from name, else testId, else id, else `control`; de-duplicated with `-2`, `-3`.
  - `chooseLocator(raw) -> { locator: LocatorSpec, weak: boolean }` — order: role+name (only if `raw.roleNameUnique`), `testId` (if `raw.testIdUnique`), `id` (if `raw.idUnique`), else `css` with `weak: true`. `raw` is the object produced by Task 5's collector.
  - `mergeIds(oldContract|null, fresh: Contract) -> Contract` — controls whose locator equals (deep) an old control's keep the old `id`.
  - `normalizeUrl(u: string, baseUrl: string) -> string` — same-origin → `pathname + search`; other origins → full URL without hash.
- Produces (`templates/engine/classify.mjs`):
  - `compareEffect(expected: Effect, actual: Effect) -> null | { reason: 'EFFECT_LOST'|'EFFECT_CHANGED', detail: string }` — `skipped` and `none` expected never fail; actual `none` vs expected anything else → `EFFECT_LOST`; differing kind or key (`value`, `method`+`url`, `change`) → `EFFECT_CHANGED` with detail `expected <x>, got <y>`.
  - `stateCandidates(controls: RawControl[]) -> { kind: 'tab'|'menu'|'dialog', locator: LocatorSpec, name: string }[]` — `role=tab` → tab; `aria-haspopup` or `aria-expanded` present → menu; `aria-controls` pointing at a `dialog` or name matching `/open|show|more|settings/i` with `aria-haspopup=dialog` → dialog.
  - `formatFailure(regressions: Regression[]) -> string` — one line per regression: `<vp> <REASON> <role> "<name>" — <detail>`; used as the Playwright assertion message.
  - `Regression = { route, state, vp, control: string, name: string, role?: string, reason: string, detail?: string, gating: boolean }`

- [ ] **Step 1: Write failing tests** covering: locator order (unique role+name wins; non-unique falls to testId; nothing unique → css + weak); `controlId` de-duplication (`Save`, `Save` → `save`, `save-2`); `mergeIds` keeps old id for same locator and assigns new ids for new controls; `normalizeUrl('http://localhost:3000/api/x?y=1#h', 'http://localhost:3000') === '/api/x?y=1'`; every `compareEffect` branch (href same/different, request method change, request → none = `EFFECT_LOST`, skipped never fails); `stateCandidates` on three raw controls; `formatFailure` includes `Sort by P&L` verbatim.
- [ ] **Step 2: Run** `node --test test/unit/engine-pure.test.mjs` → FAIL.
- [ ] **Step 3: Implement** both modules (start each file with `// cartographer-engine 0.1.0`).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(engine): locator choice, effect comparison, failure formatting`.

---

### Task 5: Engine — browser capture and check, test file, config template, fixture app

**Files:**
- Create: `templates/engine/browser.mjs`, `templates/cartographer.contracts.mjs`, `templates/playwright.cartographer.config.mjs`, `test/fixtures/static-app/**`, `test/fixtures/serve.mjs`, `test/acceptance/helpers.mjs`, `test/acceptance/engine.test.mjs`

**Interfaces:**
- Consumes: Task 4 (`chooseLocator`, `controlId`, `mergeIds`, `normalizeUrl`, `compareEffect`, `stateCandidates`, `formatFailure`).
- Produces (`templates/engine/browser.mjs`):
  - `openState(context, baseUrl, route, steps, opts) -> { page, pageErrors: string[] }` — goto, run steps (`{click: LocatorSpec}`, `{fill: {locator, value}}`, `{press: key}`, `{hover: LocatorSpec}`), settle (rule in Global Constraints, then `document.fonts.ready`).
  - `installNetworkGuard(context, { record?: (req) => void })` — fulfils mutating methods with `200 {}`.
  - `installData(context, config, slug, vp, mode)` — `data: 'har'`: `context.routeFromHAR(<slug>.<vp>.har, { update: mode === 'update', notFound: 'fallback', url: <regex of same-origin non-static paths + apiHosts>, updateContent: 'embed', updateMode: 'minimal' })`, registered **before** `installNetworkGuard` so the guard takes priority; static assets (`/_next/`, `/@vite/`, `/node_modules/`, extensions `js css map png jpg jpeg gif svg webp ico woff woff2 ttf`) are never in the HAR. `demo`/`live`: nothing.
  - `collectControls(page) -> RawControl[]` — in-page: selector `button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch], [role=radio], [role=combobox], [data-testid]`; visible only; approximate role/name (explicit role, implicit by tag/type; name from `aria-label`, `aria-labelledby`, `<label for>`/wrapping label, text, `title`, `alt`, `placeholder`); `css` = shortest path from the nearest ancestor with `id`/`data-testid` using correct per-parent `:nth-of-type`. Then, outside the page, set `roleNameUnique` by checking `page.getByRole(role, { name, exact: true })` resolves to exactly this element (and same for testId/id).
  - `probeEffect(context, baseUrl, route, steps, control, opts) -> Effect` — links with `href` → `{kind:'href'}` without clicking; non-button-like controls (textbox, combobox, select) → `{kind:'skipped', why:'input'}`; over `maxPerRoute` or deny+safeOnly → `skipped`. Otherwise fresh page via `openState`, record a 1000 ms idle mutation baseline (if the page mutates on its own, `mutation` is unavailable), click with 1500 ms timeout, observe 1000 ms: first fetch/xhr or mutating request → `request`; URL change → `url`; new visible `[role=dialog], dialog[open]` → `dom/dialog`; `aria-expanded` flipped → `dom/expanded`; mutations (when available) → `dom/mutation`; else `none`.
  - `checkControl(page, control, vp) -> Regression|null` — locate by `locator`; if missing, try `hints` (testId, id, css): found with a different accessible name → `RENAMED` (detail `now "<name>"`), else `REMOVED`. In-page classification: `display:none`/`visibility:hidden`/`hidden` attribute (self or ancestor) → `HIDDEN`; zero-area box → `ZERO_SIZE`; `disabled` now but not in contract → `DISABLED`; after `scrollIntoViewIfNeeded`, `elementFromPoint(center)` not the element or its descendant (and not its `<label>`) → `OBSCURED`, detail `covered by <tag>#id.class1.class2`. Weak controls return regressions with `gating: false`.
  - `capture(browser, config, target, opts) -> { contract, ariaByVp: Record<vp,string>, candidates }` and `check(browser, config, contract, ariaByVp, opts) -> { regressions: Regression[], newControls: number }` — `check` also adds `PAGE_ERROR` for page errors not in `contract.pageErrors` and for navigation failures, and `ARIA_DIFF` (first 10 diff lines, `gating: config.aria === 'gate'`) from `expect(page.locator('body')).toMatchAriaSnapshot(yaml)`.
- Produces (`templates/cartographer.contracts.mjs`): reads `cartographer.config.json` from `process.cwd()` with engine-side defaults `{ baseUrl, viewports: {desktop:{width:1280,height:800}, mobile:{width:390,height:844}}, data: 'har', apiHosts: [], aria: 'warn', auth: { storageState: null }, effects: { maxPerRoute: 40, deny: 'delete|remove|pay|purchase|logout|log out|sign out', safeOnly: false }, timeouts: { settle: 10000, trial: 1500 }, pages: [], states: {} }`. Check mode (default): one `test('<route>@<state>')` per contract file (only the `CARTOGRAPHER_TARGETS` ones when that variable is set; a target without a contract is skipped); fails with `formatFailure` of gating regressions. Update mode (`CARTOGRAPHER_UPDATE=1`): targets from `CARTOGRAPHER_TARGETS` (JSON `[{route,state}]`) else `pages × (default + states)`; writes contract (via `mergeIds`), aria files and HARs. Both modes write `<CARTOGRAPHER_RESULTS_DIR ?? '.cartographer/results'>/<slug>.json` = `{ route, state, mode, regressions, newControls, controls: n, effects: n, candidates, warnings }`.
- Produces (`templates/playwright.cartographer.config.mjs`): `defineConfig` with `testDir` from config, `testMatch: 'cartographer.contracts.mjs'`, `fullyParallel: true`, `timeout: 180000`, `use: { baseURL, storageState }`, `webServer` only when `devCommand` is set (`url: baseUrl`, `reuseExistingServer: true`, `timeout: 120000`, `env`), `reporter: 'line'`.
- Fixture `test/fixtures/static-app/` (plain HTML + browser ES modules, no build): `/` (tabs `Overview`/`Holdings` switching panels in place; `Refresh` button → `GET /api/holdings`; `Sort by P&L` → reorders a table; `About` link → `/about`; a `Delete` button → `POST /api/delete`), `/pricing` (`Checkout` → `POST /api/checkout`; `Save (draft)` → opens a `<dialog>`); shared `src/components/header.js` imported by both page scripts. `serve.mjs`: `startServer(dir, { port = 0, failApi = false }) -> { url, close }` with `node:http`, serving files and JSON for `/api/*` (`failApi` → 500).
- `test/acceptance/helpers.mjs`: `makeProject(name) -> root` (copies the static app plus `cartographer.config.json`, engine, test file and config template into `test/.tmp/with space/<name>/`, so `@playwright/test` resolves from this repo's `node_modules`); `runPlaywright(root, env) -> { code, results: Record<slug, Result> }`; `mutate(root, rel, from, to)`.

- [ ] **Step 1: Write failing acceptance tests** in `engine.test.mjs`, each on a fresh project with the server started, capture via update mode, then one mutation, then check mode:

| Test | Mutation | Expect |
|---|---|---|
| capture is deterministic | none; capture twice | identical contract JSON |
| capture never sends mutating requests | none | server saw 0 POSTs during capture |
| records effects | none | `refresh` → `request GET /api/holdings`; `about` → `href /about`; `save-draft` → `dom/dialog`; `checkout` → `request POST /api/checkout` |
| removed | delete the Refresh button | `REMOVED` refresh |
| renamed | label `Refresh` → `Reload` | `RENAMED` refresh, detail mentions `Reload` |
| effect lost | remove Sort handler | `EFFECT_LOST` sort-by-p-l |
| effect changed | Refresh calls `/api/holdings2` | `EFFECT_CHANGED` |
| obscured | add full-page transparent `div.overlay` | `OBSCURED`, detail contains `div.overlay` |
| hidden on mobile | `@media (max-width:480px){#refresh{display:none}}` | `HIDDEN` vp `mobile` only |
| zero size | `#refresh{width:0;height:0;padding:0;border:0;overflow:hidden}` | `ZERO_SIZE` |
| page error | throw in header.js | `PAGE_ERROR` on both routes |
| additions pass | add a new button | pass, `newControls >= 1` |
| state covered | hide `Sort by P&L` inside the Holdings tab only | `REMOVED` on `/@holdings` |
| HAR replay | capture, then restart server with `failApi: true` | check passes |
| human re-baseline | remove Refresh, run update mode, then check | pass, contract has no `refresh` |

- [ ] **Step 2: Run** `node --test test/acceptance/engine.test.mjs` → FAIL.
- [ ] **Step 3: Implement** `browser.mjs`, the contracts test file, the config template, the fixture and helpers.
- [ ] **Step 4: Run** → PASS. Run it three times in a row; all three must pass (flake check).
- [ ] **Step 5: Commit** `feat(engine): browser capture/check, contracts test file, fixture app`.

---

### Task 6: Runner and setup scripts

**Files:**
- Create: `scripts/run.mjs`, `scripts/setup.mjs`, `test/unit/run.test.mjs`, `test/acceptance/run.test.mjs`

**Interfaces:**
- Consumes: Task 2 (config, state), Task 3 (`computeScope`), Task 5 (results files, test titles).
- Produces (`scripts/run.mjs`):
  - Targets are passed to Playwright only through `CARTOGRAPHER_TARGETS` (JSON) in **both** modes; the contracts test file generates tests only for those targets when the variable is set. No `--grep` is used (Playwright greps the full title path, which makes exact matching unreliable).
  - `runSpec(root, { mode: 'check'|'update', targets?: {route,state}[], timeoutMs, spawnFn? }) -> Promise<RunResult>`; `RunResult = { status: 'PASSED'|'FAILED'|'NOT_CHECKED', regressions: Regression[], allowed: Regression[], warnings: string[], newControls: number, summary: {route,state,controls,effects}[], candidates: object[], reason?: string }`. Resolves `@playwright/test/cli.js` from the project (missing → `NOT_CHECKED`, reason `Playwright is not installed in this project; run /cartographer:map`); without `devCommand`, `fetch(baseUrl)` with a 3000 ms timeout first (unreachable → `NOT_CHECKED`, reason `could not reach <baseUrl>`); spawns `process.execPath <cli.js> test -c playwright.cartographer.config.mjs` (cwd = root) with env `CARTOGRAPHER_UPDATE`, `CARTOGRAPHER_TARGETS`, `CARTOGRAPHER_RESULTS_DIR` (cleared before the run); on timeout kills the process tree (`taskkill /pid <pid> /T /F` on Windows, process group kill elsewhere) → `NOT_CHECKED` reason `timeout`. Filters regressions through `readAllow(root)` (match on control id or name, case-insensitive; `removed` allows REMOVED, `renamed` allows RENAMED/REMOVED, `changed` allows any reason) into `allowed`. Non-gating regressions go to `warnings`.
  - `formatDelta(result: RunResult, attempt: number, max: number) -> string` — the agent-facing text: first line `Cartographer: <n> regression(s) (attempt <a> of <max>). Fix them without undoing the requested change:`; then one line per regression `<route>@<state> [<vp>] <REASON> <role> "<name>" — <detail>`; then at most 3 warning lines; then `If a change is intended, add it to .cartographer/allow.json.`
  - CLI: `node run.mjs --root <dir> --mode check|update [--targets <json>] [--from-run <agentKey>] [--clear-run <agentKey>]` — `--from-run` computes targets with `computeScope` from that run's files; prints `formatDelta` on failure, else a ≤ 10-line summary (`locked <n> controls (<e> with effects) on <route>@<state>`, candidate states, warnings). Exit code 0 pass, 1 fail, 2 not checked. `--clear-run` clears that run file after a pass.
- Produces (`scripts/setup.mjs`): `setup(root, { baseUrl?, devCommand? }) -> { created: string[], updated: string[], playwrightInstalled: boolean, notes: string[] }` — writes `cartographer.config.json` if missing (`devCommand` from `package.json` `scripts.dev` → `npm run dev`; `baseUrl` port 3000 for `next`, 5173 for `vite`, else 3000); copies `templates/engine/*`, the contracts test file and the config template, skipping files whose first line already equals the current engine header and overwriting older ones (listed in `updated`); adds `.cartographer/` to `.gitignore` once; `notes` includes the GitHub Actions snippet text. CLI: `node setup.mjs --root <dir> [--base-url <u>] [--dev-command <c>]` prints the result as JSON.

- [ ] **Step 1: Write failing tests.**
  - `run.test.mjs` (unit): with a stub `spawnFn`, the env passed for targets `[{route:'/blog/[slug] (x)',state:'default'}]` round-trips through `JSON.parse(env.CARTOGRAPHER_TARGETS)` unchanged; allow filtering moves an allowed `REMOVED` to `allowed` and keeps others; `formatDelta` for 2 regressions + 5 warnings has ≤ 3 warning lines and is under 1200 characters; `runSpec` with an unreachable `baseUrl` and no `devCommand` returns `NOT_CHECKED` within 4000 ms; missing Playwright → `NOT_CHECKED` with the reason above; a `spawnFn` that never exits with `timeoutMs: 500` → `NOT_CHECKED`/`timeout`.
  - `setup` (unit, temp dir with a `package.json` that has `next` and `scripts.dev`): creates config with port 3000 and `npm run dev`; second run creates nothing and updates nothing; `.gitignore` contains `.cartographer/` exactly once; an engine file with an older header is overwritten and listed in `updated`.
  - `test/acceptance/run.test.mjs`: on a fixture project under `test/.tmp/with space/`, `node scripts/run.mjs --mode update` then `--mode check` exit 0; after the Refresh button is removed, `--mode check` exits 1 and stdout contains `REMOVED` and `"Refresh"`; with `allow.json` = `[{control:'refresh', change:'removed'}]` it exits 0.
- [ ] **Step 2: Run** `npm test` and `node --test test/acceptance/run.test.mjs` → FAIL.
- [ ] **Step 3: Implement** `run.mjs` and `setup.mjs`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: runner with compact deltas, and project setup`.

---

### Task 7: Hooks — edit tracking and the gate

**Files:**
- Create: `hooks/hooks.json`, `hooks/track.mjs`, `hooks/gate.mjs`, `test/unit/hooks.test.mjs`

**Interfaces:**
- Consumes: Task 2 (`findProjectRoot`, `loadConfig`, `toRel`, `isUiFile`, state functions, `withLock`, `writeLastDelta`), Task 3 (`computeScope`), Task 6 (`runSpec`, `formatDelta`).
- Produces:
  - `hooks.json`: `PostToolUse` matcher `Edit|Write|MultiEdit|NotebookEdit` → `node "${CLAUDE_PLUGIN_ROOT}/hooks/track.mjs"` timeout 10; `Stop` and `SubagentStop` → `node "${CLAUDE_PLUGIN_ROOT}/hooks/gate.mjs"` timeout 180.
  - `track.mjs`: `track(input) -> void` — file = `tool_input.file_path ?? tool_input.notebook_path`; root = `findProjectRoot(file)`; no root, not a UI file, or `gate === 'guard-only'` with no `.cartographer/allow.json` present → return; else `addFile(root, input.agent_id ?? 'main', rel)`. No stdout. Any exception → swallowed, exit 0.
  - `gate.mjs`: `decide(input, deps = { runSpec, computeScope, now }) -> Promise<{ stdout: string|null }>` and a `main()` that reads stdin, calls `decide`, prints `stdout` if any, exits 0. Rules:
    1. root = `findProjectRoot(input.cwd)`; none → `null`. agentKey = `input.agent_id ?? 'main'`; `Stop` events with an `agent_id` are ignored (only `SubagentStop` gates subagents). No run or no files → `null`.
    2. Scope from run files. No targets → clear run, `null`. Targets with `missingContracts` only → clear run, `systemMessage` `Cartographer: no contract yet for <routes>; run /cartographer:map to protect them.`
    3. `withLock` → `runSpec(root, { mode: 'check', targets, timeoutMs: config.timeouts.gate })`; lock busy → treat as `NOT_CHECKED` reason `another check is running`.
    4. `PASSED` → clear run; `{"systemMessage": "Cartographer: <n> route(s) checked, no regressions." + (newControls ? " <k> new control(s) not locked yet; /cartographer:map locks them." : "")}`.
    5. `FAILED` → `attempts += 1`; if `attempts <= 3`, save run, `writeLastDelta`, output `{"decision":"block","reason": formatDelta(result, attempts, 3)}`; else clear run, `writeLastDelta`, output `{"systemMessage": "Cartographer: still failing after 3 fix attempts. Details: .cartographer/last-delta.json"}`.
    6. `NOT_CHECKED` → if `!run.notified`, set `notified`, save, output `{"systemMessage": "Cartographer: regressions not checked (<reason>)."}`; else `null`.
    7. Config error or any exception → `{"systemMessage": "Cartographer: <message>"}`; never `decision: block`.

- [ ] **Step 1: Write failing tests** in `hooks.test.mjs` (temp projects; `runSpec` stubbed through `deps`):
  - `track` in a dir without config returns in < 200 ms and writes nothing; spawning `node hooks/track.mjs` with that stdin exits 0 with empty stdout.
  - `track` with a Windows-style absolute path inside the root records `src/home.js` (win32 only) and with `agent_id: 'sub1'` writes `run-sub1.json`.
  - `track` ignores `README.md` and files under `tests/cartographer/`.
  - `decide`: FAILED three times → three `block` outputs with `attempt 1 of 3`, `2 of 3`, `3 of 3`; fourth → `systemMessage` and run cleared.
  - `decide`: PASSED → `systemMessage` contains `no regressions`, run cleared.
  - `decide`: NOT_CHECKED twice → message once, then `null`.
  - `decide`: `Stop` input with `agent_id` → `null` even when `run-<id>.json` has files; `SubagentStop` with the same id → runs the check.
  - `decide`: malformed `cartographer.config.json` → `systemMessage` starting `Cartographer: cartographer.config.json`, never `block`.
  - Spawning `node hooks/gate.mjs` with a Stop input for a project without config exits 0 with empty stdout.
- [ ] **Step 2: Run** `node --test test/unit/hooks.test.mjs` → FAIL.
- [ ] **Step 3: Implement** the three files.
- [ ] **Step 4: Run** `npm test` → PASS; `claude plugin validate .` → no errors.
- [ ] **Step 5: Commit** `feat: edit-tracking and regression-gate hooks`.

---

### Task 8: Skills, README and docs

**Files:**
- Create: `skills/map/SKILL.md`, `skills/guard/SKILL.md`, `README.md` (replace), `CHANGELOG.md`, `test/unit/skills.test.mjs`

**Interfaces:**
- Consumes: CLIs from Tasks 3 and 6 (`scope.mjs`, `run.mjs`, `setup.mjs`) with the flags defined there. Skill bodies call them as `node "${CLAUDE_PLUGIN_ROOT}/scripts/<x>.mjs" --root "<project root>" …`.

- [ ] **Step 1: Write failing test** `skills.test.mjs`: each SKILL.md has frontmatter with `name` (`map`, `guard`) and a `description` under 1024 characters that says when to use it; no `triggers:` key; every `scripts/<x>.mjs` and flag mentioned in a skill body exists in the script's CLI (parse `--flag` tokens from the body and grep the script source for each).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Write the skills** (follow superpowers:writing-skills; keep each body under ~150 lines; imperative steps; no process narration):
  - `map` (`argument-hint: "[route…]"`): find root (dir with `package.json` nearest the cwd); run `setup.mjs`; if `playwrightInstalled` is false, **ask the user** before running `npm i -D @playwright/test` and `npx playwright install chromium`; confirm `baseUrl`/`devCommand`/`data` with the user in one short message when the config was just created; `scope.mjs --list-routes`; pick the routes given as args, else ask which (default all, max 10), write them to `pages`, fill `samples` for dynamic routes by asking; `run.mjs --mode update`; propose states from `candidates` (tabs, menus, dialogs) in one message, write accepted ones to `config.states` as `steps`, run update again for those; show the summary and the CI snippet from setup `notes`; remind the user to commit `cartographer.config.json`, `playwright.cartographer.config.mjs` and `tests/cartographer/`.
  - `guard` (`argument-hint: "<task>"`): (1) ensure the config exists, else run the map flow for the routes in question; (2) identify the target component files with a minimal search (names from the task; Grep before Read; never read unrelated files); (3) `scope.mjs <files>`; capture `missingContracts` with `run.mjs --mode update --targets` **before any edit**; (4) extract intended removals/renames/changes from the task into `.cartographer/allow.json` (always write the file, `[]` when nothing is intended; its presence marks an active guard run for `gate: "guard-only"`) and print a ≤ 10-line scope summary that lists them; (5) do the task, using the design skill the user named, and tell any subagent you delegate to that Cartographer will check its UI edits; (6) run `run.mjs --mode check --from-run main --clear-run main`; on failure fix only what the delta names without undoing the feature, re-run, at most 3 attempts; after 3, stop and show the user the remaining regressions with two options (fix by hand / approve as intended → add to allow.json and re-run); (7) on pass, `run.mjs --mode update --targets <scope targets>` to lock new controls, delete `allow.json`, and report: routes checked, controls locked, allowed changes. Rule stated in the skill: never edit contract files to make a check pass.
  - `README.md`: what it does (3 sentences), install (`/plugin marketplace add vishalrai123/Cartographer`, `/plugin install cartographer@cartographer`), quick start (`/cartographer:map`, `/cartographer:guard …`), what gets committed, CI snippet, config reference table (every key with default), reason codes table, how humans re-baseline (`CARTOGRAPHER_UPDATE=1 npx playwright test -c playwright.cartographer.config.mjs --grep "<route>"`), limits (v0.1 frameworks, no screenshots, effects desktop-only), license.
  - `CHANGELOG.md`: `0.1.0 — 2026-12-18` with the feature list.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `docs: map and guard skills, README, changelog`.

---

### Task 9: Live smoke test in Claude Code

Done by the coordinator, not a subagent: it needs the real `claude` CLI.

**Files:**
- Create: `test/smoke/README.md` (how to rerun), `docs/superpowers/notes/2026-12-18-smoke.md` (results)

- [ ] **Step 1:** Make a fixture project with `makeProject('smoke')`, start the server, run `setup.mjs` and `run.mjs --mode update`.
- [ ] **Step 2:** Run `claude -p --plugin-dir <repo> "Add a transparent full-page decorative div with class glow to the home page"` in the project dir (with a permission mode that allows edits). Expect: the Stop hook blocks with `OBSCURED … div.glow`, Claude fixes it (e.g. `pointer-events:none`), the final check passes. Record the transcript summary.
- [ ] **Step 3:** Run a prompt that delegates the edit to a subagent; confirm the `SubagentStop` gate blocks the subagent, not the main session. If `agent_id` is missing or the block doesn't reach the subagent, change `gate.mjs` to fall back to gating at the main `Stop` for all agents' runs, with a test, and note it.
- [ ] **Step 4:** Run with the server stopped; confirm a single "not checked" message and no block.
- [ ] **Step 5: Commit** results; push.
