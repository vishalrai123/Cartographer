# Playwright APIs and Behavior Verification for a UI Regression Guard (as of late 2026)

Scope: Playwright primitives for a Cartographer-style regression guard. Latest release seen in docs: **1.66** (release notes page, fetched 2026-12). Version numbers below come from the official docs' "Added in" annotations and the release-notes page unless marked otherwise. Items marked **[UNVERIFIED]** were not confirmed against a primary source in this pass.

---

## 1. ARIA snapshots

### Takeaway
Aria snapshots are the cheapest structural regression primitive Playwright ships: a YAML tree of roles, accessible names, states and selected attributes, matched with partial/regex-capable templates. Introduced in **1.49**, with most options added through 1.52–1.63. Pin the Playwright version in the guard because output changed between releases (1.65 and 1.66 changed names and `required`).

### Cited Findings

**Versions (release notes, [Playwright release notes](https://playwright.dev/docs/release-notes)):**
- 1.49: `expect(locator).toMatchAriaSnapshot()` introduced.
- 1.50: Snapshots can be stored in separate YAML files; `pathTemplate` option for `toHaveScreenshot` and `toMatchAriaSnapshot`.
- 1.52: `/children` (strict matching) and `/url` (link destinations) properties.
- 1.56: Renders and compares `input` `placeholder`.
- 1.59: `page.ariaSnapshot()` added; `locator.ariaSnapshot()` gains `depth` and `mode` (`"ai"` | `"default"`).
- 1.60: `expect(page).toMatchAriaSnapshot()` works on a Page; `boxes` option on `ariaSnapshot()` (appends `[box=x,y,width,height]`).
- 1.62: `signal` (AbortSignal) option on many methods, including `toMatchAriaSnapshot`.
- 1.63: `ariaSnapshotJSON()` added on Locator and Page (returns tree as JSON; accepts `mode`, `depth`, `boxes`); aria snapshots recordable in traces.
- 1.64: `page.getByRef()` locates an element by aria ref (e.g. `e2`) from `page.ariaSnapshot()` in `'ai'` mode.
- 1.65: **Behavior change:** text not rendered (e.g. inside a closed `<details>`) no longer counts toward accessible names or aria snapshots. Can alter `getByRole` with name and `toMatchAriaSnapshot` results.
- 1.66: **Behavior change:** controls with native `required` or `aria-required="true"` now render `[required]`, which may force snapshot updates. `<option>`/`<optgroup>` names use the `label` attribute. AI-mode snapshots shorten link URLs and add `/baseURI` on iframe nodes.
- Sources: [Release notes](https://playwright.dev/docs/release-notes); version of 1.49 also corroborated by a [search summary of 1.49 release](https://newreleases.io/project/pypi/playwright/release/1.49.0) (secondary).

**Signatures and options:**
- `locator.ariaSnapshot(options?)` — Added 1.49 (method); options: `boxes` (1.60), `depth` (1.59), `mode` (1.59), `signal` (1.62), `timeout` (default `0`, no timeout). **No `ref` option** — refs appear in output only in `mode: "ai"`. Source: [Locator API](https://playwright.dev/docs/api/class-locator).
- `page.ariaSnapshot(options?)` — Added 1.59; returns `Promise<string>`; options `boxes`, `depth`, `mode`, `signal`, `timeout` (default 0). Source: [Page API](https://playwright.dev/docs/api/class-page).
- `expect(locator).toMatchAriaSnapshot(expected: string, options?)` / `toMatchAriaSnapshot(options)` — Added 1.60 for the overloads (per [PageAssertions API](https://playwright.dev/docs/api/class-pageassertions)); the locator-level matcher dates to 1.49 per release notes. Options: `name` (stores snapshot as separate `.aria.yml`; if omitted, sequential names generated), `timeout` (defaults to the `expect` timeout), `signal` (1.62).
- Empty-string template `''` generates a snapshot on the fly. Source: [ARIA snapshots docs](https://playwright.dev/docs/aria-snapshots).

**YAML format** (source: [ARIA snapshots docs](https://playwright.dev/docs/aria-snapshots)):
- Node syntax: `- role "name" [attribute=value]`; indentation = nesting.
- Examples: `- heading "Title" [level=1]`, `- link "Read more...":` with child `- /url: "#more-info"`, `- checkbox [checked]`, `- button "Toggle" [pressed=true]`.
- Quoted names match exactly; `/pattern/` is a regex (works in names, text, `/url` values, e.g. `- heading /Issues \d+/`).

**Matching rules (same source):**
- Case-sensitive; whitespace in names/text normalized; **order-sensitive** among siblings.
- Partial matching: omit a name or attribute to skip checking it (`- button` matches any button).
- A single-node template can match at any depth within the scope; multiple top-level nodes must share a parent, in order.
- `/children` modes: `contain` (default), `equal`, `deep-equal`. Global default via config `expect.toMatchAriaSnapshot.children`.
- Retry: the assertion is retried until the expect timeout.

**Snapshot files and updates:**
- `name` option → separate file, default location `<testfile>.spec.ts-snapshots/`; one snapshot serves all browsers. Customize with `expect.toMatchAriaSnapshot.pathTemplate` / `snapshotPathTemplate` (e.g. `'__snapshots__/{testFilePath}/{arg}{ext}'`).
- `--update-snapshots` (`-u`) modes: default (missing snapshots are created but their tests fail), `missing` (create missing, tests pass), `changed` (update mismatches), `all`, `none`.
- `--update-source-method` (inline templates): `patch` (default; git-apply diff), `3way` (conflict markers), `overwrite`.
- Source: [ARIA snapshots docs](https://playwright.dev/docs/aria-snapshots).

**What is included** (same source): roles, accessible names, text content, attribute values for `checked`, `disabled`, `expanded`, `invalid` (`[invalid]`, `[invalid=grammar]`, `[invalid=spelling]`; `false` omitted), `level`, `pressed`, `required` (`[required=false]` assertable), `selected`; link destinations via `/url`; `placeholder` for inputs (1.56).
- **Not explicitly documented / excluded:** bounding boxes (only with `boxes`, 1.60), CSS styles, computed colors, `data-testid`/`id` attributes (**[UNVERIFIED]** — the docs do not list data-* or id as rendered; treat as not included), event handlers, `href` as such (only as `/url` child of links).

### Inferences
- Aria snapshots catch structural/semantic regressions (missing button, wrong role, lost label, checkbox state flip) but are **blind to styling, visibility-by-CSS, pointer interception, and whether a click does anything**. Pair them with actionability and behavior checks.
- Use `toMatchAriaSnapshot` on a **locator scoped to the component** (see §1 size) rather than the page, to keep snapshots small and diffs local.
- Partial matching (omit names, use regex for dynamic parts, `/children: contain`) is the mechanism for "allow additions but lock existing controls" — the closest built-in analogue to Cartographer's "preserve locked anchors" rule.

### Gaps
- **Typical token size of an aria snapshot of a real page:** not found in this pass. Must be measured empirically (e.g. snapshot a locator for a representative component and count tokens). Scoping to a locator and using `depth` are the documented levers.
- Whether `data-testid` / `id` appear in aria snapshot output: not confirmed.
- Exact behavior of `/children` default vs. `contain` across all 1.52+ releases: not verified beyond docs.

---

## 2. Visual comparison: `expect(page).toHaveScreenshot()`

### Takeaway
`toHaveScreenshot` has a stable option set (mask, threshold, maxDiffPixels(Ratio), animations, stylePath, caret, scale, fullPage, clip, timeout). Cross-OS rendering differences are the dominant flake source; the documented fix is generating and comparing baselines in one fixed environment (Docker/CI), not tuning tolerances.

### Cited Findings
Options table, [PageAssertions API](https://playwright.dev/docs/api/class-pageassertions):
- `name` (positional or in options; must end `.png` or `.webp`).
- `mask: Locator[]` — overlays matching elements with a box; also applies to invisible elements unless filtered to visible.
- `maskColor` — default `#FF00FF`; added 1.35.
- `maxDiffPixels: number`, `maxDiffPixelRatio: number (0–1)` — defaults come from `expect.toHaveScreenshot` in config.
- `threshold` — default **0.2**, per-pixel perceived color difference in YIQ space, 0 strict to 1 lax. Source: [Test snapshots docs](https://playwright.dev/docs/test-snapshots).
- `animations: "disabled" | "allow"` — default `"disabled"`; finite animations fast-forwarded, infinite ones reset then replayed after capture.
- `stylePath: string | string[]` — stylesheet applied during capture (hide dynamic regions); pierces Shadow DOM, applies to inner frames; added 1.41. Docs example hides iframes with `visibility: hidden`.
- `caret: "hide" | "initial"` — default `"hide"`.
- `scale: "css" | "device"` — default `"css"`.
- `fullPage` (default false), `omitBackground` (default false; not for JPEG), `clip`, `timeout` (config default), `signal` (1.62).
- Added in: `toHaveScreenshot` 1.23; `.webp` snapshot storage 1.62; `type: 'webp'` config default 1.64. Sources: [PageAssertions API](https://playwright.dev/docs/api/class-pageassertions), [Release notes](https://playwright.dev/docs/release-notes).

Operational notes ([Test snapshots docs](https://playwright.dev/docs/test-snapshots)):
- Default storage: `<testfile>-snapshots/`, name suffixed with browser and platform (e.g. `-chromium-darwin.png`); project name replaces `chromium` when multiple projects. `snapshotPathTemplate` customizes.
- First run: snapshot missing → writes actual screenshot after two consecutive matching captures; test fails the first time.
- Update: `npx playwright test --update-snapshots`.
- Hover state is captured; move the mouse off (`page.mouse.move(-1,-1)`) before capture.
- Docs explicitly say rendering "can vary based on the host OS, version, settings, hardware, power source (battery vs. power adapter), headless mode"; run tests where baselines were generated.
- Commit the `*-snapshots` directories and review diffs to them.

Practitioner guidance (secondary, [search summary](https://dev.to/custodiaadmin/how-to-add-visual-regression-testing-to-playwright-20m5); [adequatica OS-independent screenshot testing with Docker](https://adequatica.github.io/2025/04/10/operating-system-independent-screenshot-testing-with-playwright-and-docker.html); [Argos: stabilize text rendering](https://argos-ci.com/docs/learn/reliability-and-flakiness/flaky-tests/stabilize-text-rendering)):
- Generate baselines in the same container image as CI (official Playwright Docker image); don't generate on a laptop.
- Missing/fallback fonts change glyphs; install a fixed font set (e.g. Noto) and await `document.fonts.ready` before capturing.
- Install browser system deps in CI (`npx playwright install --with-deps`).
- Mask volatile regions (clocks, avatars, ads, live counters); hide caret; disable animations.
- Several sources advise against raising tolerances as the first fix.
- These are vendor/blog sources; treat numbers as anecdotal.

### Inferences
- For a guard that must work across developer machines, **don't use screenshot diffs as the default gate**; use them only for opt-in restyle checks run in Docker. Structural/behavioral checks are far less flaky.
- Locator-scoped screenshots (`expect(locator).toHaveScreenshot()`) reduce cross-platform surface area; the locator overload exists in the same family (not separately verified here).

### Gaps
- No primary-source numbers for flake rates or threshold values that are safe across OSes.
- `mask` default behavior and `maskColor` interplay confirmed only at the summary level.
- Specific font list recommended by Playwright itself: none found (only blogs).

---

## 3. Actionability and `click({ trial: true })`

### Takeaway
`trial: true` runs the full actionability check set for the click but does not perform the click. It is therefore a usable "is this control reachable and enabled right now" probe. Whether it would fail specifically on an overlay is **inferred**, based on "Receives Events" being part of click's checks.

### Cited Findings
- Actionability checks ([Actionability docs](https://playwright.dev/docs/actionability)):
  - **Visible:** non-empty bounding box, no `visibility:hidden`. `display:none` and zero-size → not visible. `opacity:0` **is** visible.
  - **Stable:** same bounding box for ≥2 consecutive animation frames.
  - **Enabled:** not `[disabled]`, not inside disabled `<fieldset>`, not descendant of `[aria-disabled=true]`.
  - **Editable:** enabled and not readonly (not applicable to click).
  - **Not Inert:** not inside an `inert` subtree.
  - **Receives Events:** the element is the hit target at the action point (an overlay capturing the click fails this).
  - For `locator.click()` the docs list: Visible, Stable, Receives Events, Enabled, Not Inert.
  - `force: true` skips "non-essential" checks (docs example: skips receives-events check).
  - If checks don't pass within `timeout`, the action fails with `TimeoutError`. The docs do not describe a dedicated "intercepts pointer events" error message (**[UNVERIFIED]** wording).
- `locator.click(options)` — Added 1.14. `trial` (default false): "When set, this method only performs the actionability checks and skips the action." Keyboard `modifiers` are still pressed in trial mode. `force` (default false). `timeout` (default 0 = no timeout; config `actionTimeout`, `setDefaultTimeout()` can change). Source: [Locator API](https://playwright.dev/docs/api/class-locator).
- Playwright's own docs present `trial` as the way to test an element before acting; the actionability page itself does not mention `trial`.

### Inferences
- `click({ trial: true })` detects: hidden, disabled, unstable (animating), not-attached, and **obscured by an overlay** (receives-events). It does **not** verify that the click has any effect (see §4).
- Set a short explicit `timeout` (e.g. 1–2 s) for a guard; the default of `0` means "wait forever" and would hang a verifier.
- An overlay that is transparent but still intercepting clicks will fail receives-events and be reported as a timeout, so the guard can flag it without a separate z-index check — but the error text will need parsing to produce the "broken selector + reason" delta the design calls for.

### Gaps
- Exact error text when an element is obscured by another element during trial: not confirmed.
- Whether `trial` treats `opacity:0` overlays as receiving events: not confirmed (docs say opacity:0 is visible; interception behavior assumed from hit-testing).

---

## 4. Behavior verification ("does the click still do something?")

### Takeaway
Playwright's primitives let a guard assert the **effect** of an interaction: a network request fired with expected URL/method, a URL change, a DOM change, or a stubbed response. Event-listener introspection via CDP is possible but is a fragile, non-public-facing technique; prefer observable effects.

### Cited Findings
- `page.waitForRequest(urlOrPredicate, { timeout, signal })` and `page.waitForResponse(...)` — Added before v1.9. Argument: string glob, RegExp, or predicate. Default timeout **30 s**. `signal` added 1.62. Source: [Page API](https://playwright.dev/docs/api/class-page).
- Recommended pattern: create the waiter **before** the action with no `await`, then await after the click (docs comment: "Note no await"). Source: [Network docs](https://playwright.dev/docs/network). (Promise.all pattern is common practice; not shown in the fetched page.)
- `page.route(url, handler)` — handler semantics: `route.continue()` (optionally modified), `route.fulfill()` (respond without network), `route.abort()`; `route.fallback()`; a route handles the original request once; 3xx fulfill not re-interceptable (WebKit rejects). Source: [Network docs](https://playwright.dev/docs/network).
- `page.routeFromHAR(har, options)` — Added **1.23**. Options: `url` (string/RegExp filter); `notFound: "abort" | "fallback"` (default abort); `update: boolean` ("updates the given HAR with the actual network information instead of serving from file"); `updateContent: "embed" | "attach"` and `updateMode: "full" | "minimal"` (default `minimal`) — both added **1.32**. Source: [Page API](https://playwright.dev/docs/api/class-page).
- `locator.boundingBox()` — Added 1.14; returns `null` when not visible; coordinates relative to main-frame viewport, can be negative. Source: [Locator API](https://playwright.dev/docs/api/class-locator).
- **CDP `DOMDebugger.getEventListeners`:** parameters per third-party bindings and Chromium sources: `objectId` (Runtime.RemoteObjectId, required), `depth` (int, default 1, -1 = entire subtree), `pierce` (bool, default false; experimental, added via a 2017 Chromium CL). Sources: [Chromium DOMDebugger.pdl](https://chromium.googlesource.com/devtools/devtools-frontend/+/main/node_modules/devtools-protocol/pdl/domains/DOMDebugger.pdl), [cdp-protocol Rust binding](https://docs.rs/cdp-protocol/0.3.1/source/src/dom_debugger.rs), [Go cdproto domdebugger](https://pkg.go.dev/github.com/chromedp/cdproto/domdebugger). **Official CDP viewer page did not render in this pass** — field list (type, useCapture, passive, once, scriptId, lineNumber, columnNumber, handler) is **[UNVERIFIED]** from memory.

### Inferences
- **Recommended behavior checks, in order of robustness:**
  1. Assert a **network effect** of the click: `Promise.all([page.waitForRequest(...), locator.click()])` or `waitForResponse`, with a URL/method predicate — robust to styling, stable across OS.
  2. Assert a **navigation/URL effect**: `expect(page).toHaveURL(...)` after click.
  3. Assert a **DOM effect**: e.g. a dialog or menu becomes visible (`expect(locator).toBeVisible()`).
  4. For **offline/determinism**: stub responses with `page.route` / `routeFromHAR` so the effect is reproducible; record the HAR once with `recordHar` (option name per API docs; not fetched in this pass).
- `getEventListeners` (CDP) would let a guard confirm a click handler is still bound, but it couples the guard to Chromium and to internal handler identity; it is a last-resort/debug signal, not a default gate. Also note that a bound handler can be a no-op — listener presence ≠ behavior.
- Framework props inspection (React fiber/`__reactProps$` keys) is implementation-coupled and breaks on any refactor; **not recommended** for a regression guard that must survive design-skill restyles.
- Interaction recording: codegen (`npx playwright codegen`) and the trace viewer (`--trace on`) are for **humans authoring/debugging** flows; they do not produce assertions by themselves. HAR recording + `routeFromHAR` is the documented route to replayable network fixtures.

### Gaps
- Playwright's `waitForRequest` and `route` full signatures beyond what is quoted: not fully re-read.
- No authoritative source found on flakiness rates of `waitForRequest` races; known pitfall is creating the waiter after the click (missed event). Mitigation: create waiter first.
- Whether recent CDP versions changed `getEventListeners` fields: not verified.

---

## 5. Accessibility: `@axe-core/playwright`

### Takeaway
`@axe-core/playwright` provides an `AxeBuilder` that scopes and filters an axe-core scan run against a live page. It catches a subset of a11y regressions; cost is one in-page scan per call, and the docs give no performance figures.

### Cited Findings
Source: [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing).
- Import: `import AxeBuilder from '@axe-core/playwright';` (CJS: `require('@axe-core/playwright').default`).
- `new AxeBuilder({ page })`; `.include(selector)`; `.exclude(selector)` (excludes descendants and disables all rules on them); `.withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa', ...])`; `.disableRules([ids])`; `.analyze()` → results.
- Results: `violations` (each has `id` and `nodes[].target` selectors); docs say results also contain passing rules and inconclusive elements (property names `passes`/`incomplete` not named in the page; standard axe-core result shape, **[UNVERIFIED]** for this binding's version).
- Docs: "Automated accessibility tests can detect some common accessibility problems"; wait for UI state before `analyze()`, or elements can be missed.
- No performance/cost figures, no version annotations, no headless color-contrast caveat stated in the docs.

### Inferences
- For a guard, run `withTags(['wcag2a','wcag2aa'])` scoped with `.include(<component selector>)` to keep cost and noise down; store violation `id` + `target` as the delta.
- Contrast regressions from restyling are exactly what design skills change; a scoped color-contrast rule is a good fit, but whether contrast is reliable in headless mode is **unverified** here.

### Gaps
- Scan latency on real pages: not found.
- Known axe-core limitations with iframes/shadow DOM in this binding: not checked.

---

## 6. Multi-viewport and multi-state

Documented primitives (per API docs; only partly re-verified this pass):
- Viewports: `test.use({ viewport })` / per-project `use.viewport` in config; mobile emulation via device descriptors. **[UNVERIFIED]** not fetched in this pass.
- Stored auth: `storageState` in config/`test.use` or `browser.newContext({ storageState })`; generate once in a setup project. **[UNVERIFIED]** not fetched in this pass.
- Open menus/modals: drive with actions (`click`, `hover`) then run the same contract/locator checks; re-capture the contract per state (one contract per route+state pair keeps each snapshot small).

### Gaps
- Not re-fetched: storageState and projects docs. Treat as standard, verify before shipping.

---

## 7. Intended vs. unintended change handling

- Aria snapshots: partial templates allow additions (omit unknown children with `/children: contain`); regex for dynamic names. Update via `--update-snapshots=changed` or `missing`; inline templates via `--update-source-method`.
- Screenshots: review diffs of committed `*-snapshots` dirs; approval = committing the updated baseline.
- Cartographer-specific: a contract diff ("selector X removed") is an approval signal, not an auto-update. Recommend: the guard never auto-updates; a human (or a `--update` flag in the skill) regenerates the contract, and the diff is printed.
- Caveat from 1.65/1.66: Playwright upgrades can change aria output, so a Playwright version bump is itself a "unintended change" source. Pin the version and regenerate contracts deliberately.

---

## 8. Token/size considerations

- Aria output is YAML text, one line per node; size scales with node count in scope. **No measured sizes found.** Measure with a representative component before setting the `< 500 tokens` target from the design.
- Levers, documented: scope with `locator.ariaSnapshot()`; limit with `depth` (1.59); `mode: "default"` (not `"ai"`, which adds refs); omit `boxes` unless needed (1.60).
- Note: `ariaSnapshotJSON()` (1.63) gives structured JSON — may be easier for a script to diff than YAML, but token count may be higher; **[UNVERIFIED]**.

---

## Summary table for plugin designer

| Need | Primitive | Version | Gate-worthy? | Main pitfall |
|---|---|---|---|---|
| Element exists with role/name/state | `expect(loc).toMatchAriaSnapshot()` | 1.49 (locator), 1.60 (page) | Yes | Output changes between versions (1.65/1.66) |
| Scoped small tree | `loc.ariaSnapshot({depth})` | 1.49 / depth 1.59 | Yes | Token size unmeasured |
| Clickable, not covered | `loc.click({trial:true, timeout})` | 1.14 | Yes | Default timeout 0 hangs; error text not documented |
| Click has effect | `waitForRequest/Response` + click | pre-1.9 | Yes | Create waiter before action |
| Stable offline effect | `page.routeFromHAR` | 1.23 | Optional | HAR staleness; `update` flag rewrites file |
| Pixel layout | `toHaveScreenshot` | 1.23 | Opt-in only | Cross-OS fonts; use Docker |
| A11y rules | `@axe-core/playwright` | n/a | Yes, scoped | Wait for state before analyze; no perf figures |
| Listener bound | CDP `DOMDebugger.getEventListeners` | n/a | No (debug only) | Chromium-only; couples to internals |

## Sources
- https://playwright.dev/docs/aria-snapshots
- https://playwright.dev/docs/test-snapshots
- https://playwright.dev/docs/actionability
- https://playwright.dev/docs/api/class-pageassertions
- https://playwright.dev/docs/api/class-locator
- https://playwright.dev/docs/api/class-page
- https://playwright.dev/docs/release-notes
- https://playwright.dev/docs/network
- https://playwright.dev/docs/accessibility-testing
- https://chromium.googlesource.com/devtools/devtools-frontend/+/main/node_modules/devtools-protocol/pdl/domains/DOMDebugger.pdl (secondary for CDP)
- https://adequatica.github.io/2025/04/10/operating-system-independent-screenshot-testing-with-playwright-and-docker.html (blog)
- https://argos-ci.com/docs/learn/reliability-and-flakiness/flaky-tests/stabilize-text-rendering (vendor docs)
