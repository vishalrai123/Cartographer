# Cartographer (cartographer-ui): Prior Art for UI Regression Guards in AI-Agent Edits

Research date context: 2026-12. Verified = checked on the primary page (GitHub repo or vendor site). Search-only = seen only in search snippets or third-party aggregators; treat as unverified.
Budget note: about 18 tool calls (over the 15 soft cap). Not covered: Replay.io (no results), Applitools, Argos pricing, reg-suit, Percy's own docs, archify, Octomind's own site, any academic study of agent-induced UI regressions beyond the items below.

## Visual regression tools (Chromatic, Lost Pixel, BackstopJS, Percy, Argos, Applitools, reg-suit, Playwright toHaveScreenshot)

### Takeaway
The commercial SaaS field is paid, baseline-and-approve, and CI-centric; the open-source options are thin and partly abandoned. Lost Pixel, a leading OSS option, is now sunset. Playwright's built-in `toHaveScreenshot` is the free default. No tool in this set works from a prompt scope or an agent loop.

### Cited Findings
- **Lost Pixel: sunset.** Its GitHub repo banner reads "Lost Pixel is joining Figma" and says "We are sunsetting the product and building what's next"; the repo was archived 2026-04-22 and is read-only. MIT license. Hosted platform still advertised free; OSS users can request free Platform use by emailing oss@lost-pixel.com. — [Lost Pixel repo](https://github.com/lost-pixel/lost-pixel) (verified)
  - Conflicting: a Toolradar listing shows paid tiers ($100/$250/$670 per month) and an Argos blog post repeats the sunset claim. The repo page is the primary source and wins; the Toolradar prices are stale. — [Toolradar](https://toolradar.com/tools/lost-pixel/pricing) (search-only)
- **Chromatic pricing.** PricingSaaS lists Starter $179/mo and Pro $399/mo, Enterprise undisclosed; Argos's comparison agrees on about $179/mo entry. — [PricingSaaS](https://pricingsaas.com/companies/chromatic) (search-only), [Argos blog](https://argos-ci.com/blog/visual-testing-pricing) (search-only, vendor-authored)
- **Percy pricing.** Percy's own blog says plans start at $899–$969/mo with custom enterprise pricing. Only one figure found; it is far above other sources. — [Percy blog](https://percy.io/blog/visual-regression-testing-tools) (search-only; verify on Percy's pricing page)
- **Playwright `toHaveScreenshot`.** `maxDiffPixelRatio` is a 0–1 ceiling on the share of differing pixels (0.01 = 1%). `threshold` is per-pixel color sensitivity (Playwright default 0.2; pixelmatch default 0.1). Configurable globally under `expect.toHaveScreenshot` or per assertion. Official docs were only partly readable. — [w3schools](https://www.w3schools.com/playwright/playwright_visual_options.php), [camoa threshold guide](https://camoa.github.io/dev-guides/testing/visual-regression/workflow/vr-threshold-tuning/), [Playwright SnapshotAssertions docs](https://playwright.dev/docs/api/class-snapshotassertions) (search-only, not fully read)
- **BackstopJS.** Open source, DOM-screenshot comparison over time. Main repo `garris/backstopjs` (forks exist). A vendor blog says GitHub releases stop at v5.0.2 (2023); single vendor-sourced claim. — [garris/backstopjs](https://github.com/garris/backstopjs) (search-only), [Argos BackstopJS alternative post](https://argos-ci.com/blog/backstopjs-alternative) (vendor-authored)
- **reg-suit.** A comparison and reporting tool, not a capture framework. Plugin model: snapshot-key generators, S3/GCS publishers, notifications. — [reg-suit comparison list](https://www.positioniseverything.net/best-open-source-alternatives-to-reg-suit/) (search-only, low-quality aggregator)
- **Argos.** Open source (`github.com/argos-ci`). Screenshots captured in the real test browser, then uploaded for diffing and review. Claims come from its own blog. — [Argos 2026 visual testing comparison](https://argos-ci.com/blog/percy-vs-chromatic-vs-argos) (vendor-authored)
- **Community lists.** Visual Regression Tracker and VisualReview are self-hosted options. — [awesome-regression-testing](https://github.com/reg-viz/awesome-regression-testing) (search-only)
- **Claude Code skills that wrap these tools (not verified on repo pages):** `fernandezbaptiste/Skrillz` (visual-testing; covers Chromatic, Lost Pixel, Playwright snapshots), `jeremylongshore/claude-code-plugins-plus-skills` (performing-visual-regression-testing; Tessl review says it has no executable commands), and `agentskillexchange` playwright-visual-regression-tester (pixelmatch-based). — [Skrillz on Tessl](https://tessl.io/registry/skills/github/fernandezbaptiste/Skrillz/visual-testing) (search-only), [jeremylongshore skill on Tessl](https://tessl.io/registry/skills/github/jeremylongshore/claude-code-plugins-plus-skills/Performing%20Visual%20Regression%20Testing) (search-only)

### Inferences
- Lost Pixel's sunset removes the best free, self-hostable, baseline-and-diff option from the shortlist. Cartographer should not depend on it.
- For a zero-cost design, Playwright `toHaveScreenshot` plus `maxDiffPixelRatio` is the realistic base. Cartographer's value is in choosing which element to check, not in the pixel diff.
- Pixel diffs alone catch visual drift, not removed handlers or renamed test IDs. Those need DOM/contract checks (see Behavior tools and Gap).

### Gaps
- Applitools (AI-based diff) and Argos's current pricing: no primary-source page read.
- Percy's and Chromatic's own pricing pages: not fetched.
- Current maintenance status of reg-suit and BackstopJS: not checked on GitHub.

## Behavior-recording and test-generation tools (Meticulous, Replay.io, QA Wolf, Octomind)

### Takeaway
Meticulous is the closest prior art to "decide what to test from the running app": it selects regression sessions from recorded real usage and keeps the set current. QA Wolf and Octomind generate Playwright tests from user flows, not from a prompt-scoped change. Replay.io returned no usable results.

### Cited Findings
- **Meticulous.** Records real sessions with a script tag on internal environments. On each PR it replays a selected subset against base and head commits, stubs network calls with recorded responses (no live backend), and reports visual and behavioral diffs. "Automatic session selection" continuously changes which sessions run in CI. Feature flags seen in recordings can be varied on replay. Optional "Agent Swarm Testing" beta generates sessions for code the recordings miss. Launched an agentic test harness and MCP server in its 2026-08-05 changelog. — [Meticulous docs](https://app.meticulous.ai/docs.md), [architecture](https://app.meticulous.ai/docs/concepts/architecture-overview), [network recording](https://app.meticulous.ai/docs/concepts/network-recording-and-patching), [changelog 2026-08-05](https://app.meticulous.ai/changelog/2026-08-05) (all vendor docs, search-only read)
  - Pricing not published as of a September 2026 third-party snapshot. — [21st.dev comparison](https://21st.dev/blog/meticulous-vs-design-bug-bot) (search-only)
- **Octomind.** AI E2E platform; generates Playwright tests, runs them on PRs in CI. Auto-generated tests focus on core flows (account creation, payments). Free tier of 10 tests; paid plans quote-based. — [Octomind on Aicoolies](https://aicoolies.com/tools/octomind) (search-only); [Product Hunt](https://www.producthunt.com/p/octomind/octomind-qa-agent?page=1) (search-only)
- **QA Wolf.** Managed service; AI agents generate and maintain Playwright/Appium code the customer owns. Third-party comparison: about $40–44 per test per month (unverified). — [QA Wolf](https://www.qawolf.com/automation-ai) (vendor marketing), [Slashdot comparison](https://slashdot.org/software/comparison/Octomind-vs-QA-Wolf) (search-only)
- **Replay.io.** No results found in any search. Not covered.

### How they decide what to test (as described)
- Meticulous: real user traffic (recorded sessions), refreshed by coverage.
- Octomind / QA Wolf: generated from core user flows / app exploration, not from the changed code.
- None of the sources describe scoping by the change in the prompt or by the component graph.

### Inferences
- The "record real sessions, replay on PR" model only works once you have traffic. A dev running an agent on a local branch has none. Cartographer's equivalent would be a Playwright-driven contract captured from the target route before the edit.
- Meticulous's network stubbing is the piece worth copying: it removes backend flakiness from the regression gate.

### Gaps
- Replay.io: not researched.
- Meticulous's replay-level diff method (pixel vs DOM) is not stated in the sources read.

## AI agent ecosystem (taste-skill, impeccable, archify, Playwright MCP, Chrome DevTools MCP, UI-regression skills)

### Takeaway
Design-taste skills (taste-skill, impeccable) shape how agents write UI but include no regression guard. Playwright MCP's accessibility snapshot is the strongest existing "what is on the page" primitive for agents. Chrome DevTools MCP adds performance and DOM inspection. The regression-guard skills that exist are thin wrappers around pixel tests.

### Cited Findings
- **taste-skill** — repo `github.com/Leonxlnx/taste-skill`. Author Leonxlnx; MIT; about 131k stars, 8.9k forks, v2.6.0. Helps coding agents design and build websites, portfolios, and dashboards; the skill picks a layout, writes copy, and checks the result in a browser; includes image/font inspection and browser layout/interaction checks. Install: `npx skills add Leonxlnx/taste-skill --skill design-taste-frontend`, or `/plugin marketplace add Leonxlnx/taste-skill` in Claude Code. Scripts need Node 22+ and Chrome/Edge/Chromium. Tessl reviewers call the main skill about 1,500+ lines and verbose. Note the star count: a single 131k figure from the repo page, not independently checked. — [GitHub repo](https://github.com/Leonxlnx/taste-skill) (verified), [Tessl review](https://tessl.io/registry/skills/github/Leonxlnx/taste-skill/design-taste-frontend/review) (search-only)
  - Other repos with the same name exist (mbdev3, suboss87, 1lI1IlI11Il, and gitee mirrors) and should not be mistaken for the original.
- **impeccable** — repo `github.com/pbakaus/impeccable`. Author Paul Bakaus; Apache 2.0; 24 commands (the 24th, `craft`, is a deprecated alias); a detector that flags AI design "slop"; CLI and browser extension. Install: `npx impeccable install`. Commands include `polish`, `audit`, `critique`. No date shown on repo page. — [GitHub repo](https://github.com/pbakaus/impeccable) (verified); [Apidog write-up](https://apidog.com/blog/impeccable-claude-code-skill) (search-only)
  - Overlap: impeccable's `audit` and detector are the closest existing "review a UI" commands. Neither checks preservation of existing behavior.
- **archify** — diagram-generation skill (architecture, sequence, ERD, etc.) per the skill listing in the session. Not researched further; it generates diagrams, not UI guards.
- **Playwright MCP** — repo `github.com/microsoft/playwright-mcp`, Apache-2.0. Default page read is `browser_snapshot`, an accessibility tree with element refs, "not pixel-based input." Other tools: `browser_take_screenshot`, `browser_find` (search the snapshot by text/regex), `browser_evaluate`, `browser_wait_for`. Behind `--caps=testing`: `browser_generate_locator` and `browser_verify_*` assertion tools. README lists "self-healing tests" as an MCP use case. — [GitHub repo](https://github.com/microsoft/playwright-mcp) (verified); [Playwright MCP docs](https://playwright.dev/mcp/snapshots) (search-only)
  - Limit: elements outside the accessibility tree are hard to target; screenshots are needed for charts, canvas, and imagery. — [accessibility snapshot write-up](https://www.positioniseverything.net/how-to-use-playwright-mcp-snapshots/) (search-only)
- **Chrome DevTools MCP** — official repo `github.com/ChromeDevTools/chrome-devtools-mcp`. Public preview announced 2025-09-23. Install: `claude mcp add chrome-devtools npx chrome-devtools-mcp@latest`. Starts Chrome on first tool use. Google warns it exposes browser-instance content to the MCP client. Several same-name forks exist (BACH-AI-Tools, developGPT, ctrlshiftbryan, chen-xianfeng); check the owner before installing. — [Google dev blog](https://developer.chrome.com/blog/chrome-devtools-mcp?hl=en) (search-only), [Chrome DevTools MCP docs](https://docsearch.algolia.com/mcp/docs/repo/chromedevtools/chrome-devtools-mcp) (search-only)
- **Claude Code regression skills (Playwright-based).** `Playwright Visual Regression Suite` (ClaudSkills) uses `toMatchSnapshot` with `maxDiffPixelRatio`. `agentskillexchange/playwright-visual-regression-tester` uses pixelmatch. `testland/playwright-snapshots` on Tessl is well reviewed and includes responsive-breakpoint references. None found with a prompt-scoped, change-aware flow. — [ClaudSkills](https://claudskills.com/skills/playwright-visual-regression-suite/) (search-only), [Tessl testland](https://tessl.io/registry/testland/playwright-snapshots) (search-only)

### Inferences
- Playwright MCP's accessibility snapshot is a cheap, token-light substitute for a full DOM dump. A contract built from the snapshot plus `data-testid`/`href`/`onClick` probes fits the token budget.
- Taste and design skills generate the code that regressions come from. Cartographer should run after them as a gate, not replace them.

### Gaps
- archify: not checked for any regression feature.
- Whether taste-skill or impeccable has a "preserve behavior" rule: not checked in the repo files.
- No GitHub-search results for a Claude Code or Cursor skill that uses a 1-hop component map. Not confirmed absent; search was not exhaustive.

## Known failure modes when AI agents edit UIs

### Takeaway
The failure modes are reported mostly in vendor guides, practitioner posts, and one 2026 benchmark. The evidence supports "agents break things they were not asked to touch" but gives no measured regression rate for existing UIs.

### Cited Findings
- **Local-correctness bias.** A DEV Community post reports a feature change silently broke an unrelated existing action; the author concludes agents optimize for local correctness, not global invariants, and only the existing tests caught it. — [DEV post](https://dev.to/dqj1998/the-regression-bug-was-the-most-important-result-1ki4) (search-only, anecdote)
- **Browser-only bugs pass checks.** An Augment Code guide argues AI-generated UI can pass lint, type checks, and functional tests while introducing visual bugs visible only in the browser. Vendor marketing; treat claims as unverified. — [Augment guide](https://www.augmentcode.com/guides/visual-regression-testing-ai-generated-uis) (search-only, vendor)
- **Examples of agent-side breakage.** A Cursor forum post describes adding a modal or scroll listener in one iteration breaking existing layouts, event bindings, or state. It reports a 0% regression rate on one three-task build: an anecdote, not a study. — [Cursor forum](https://forum.cursor.com/t/multi-agent-coding-reducing-regression-in-multi-turn-builds-3-500-loc-in-22m-58s-active-time-14-14-ci/174745) (search-only)
- **Benchmark (partial).** VISTA (arXiv, June 2026) evaluates four agent systems on UI-centric app building. Finds visual fidelity and functional correctness are partially decoupled across agents. Measures new-app building, not regressions in existing UIs. — [arXiv 2605.26144](https://arxiv.org/html/2605.26144v2) (search-only, abstract-level read)
- **Practitioner note.** Unit tests do not show whether UI looks right; agents with screenshot capability can check the UI. — [DEV post](https://dev.to/kondvik/ai-field-notes-001-is-ai-frontend-development-finally-getting-good-our-opus-46-test-says-yes-5c0a) (search-only)

Failure-mode checklist cited in the brief (removed handlers, mobile layout, click-blocking overlays, renamed test IDs, a11y regressions): none of the sources above quantifies these. Treat them as plausible failure modes, not measured ones.

### Inferences
- The consistent pattern: regressions come from behavior nobody asserted. A contract of existing anchors is therefore the right cheap guard.

### Gaps
- No measured regression rate for agents editing existing UIs found.
- No published study on click-blocking overlays or `data-testid` renames by agents: not found.
- Accessibility regression by agent edits: no source found.

## Gap check: is there an existing prompt-scoped, agent-in-the-loop regression capture + verify + self-heal tool?

### Takeaway
No tool found that combines all four: prompt-scoped blast radius, a locked contract of interactive anchors, a click/visibility gate, and a bounded self-heal loop. The pieces exist separately: pixel gates (Playwright, Chromatic), session replay (Meticulous), agent-driven browser control (Playwright MCP, Chrome DevTools MCP), and design-taste skills. Confidence is moderate: the search was not exhaustive.

### Cited Findings
- Meticulous selects regression sessions automatically, but from recorded traffic and PR-time CI. It does not scope by prompt or component. — [Meticulous docs](https://app.meticulous.ai/docs.md) (search-only)
- Playwright MCP exposes snapshot and assertion tools to agents, but no contract-lock or regression gate is described in its README. — [GitHub repo](https://github.com/microsoft/playwright-mcp) (verified)
- Claude Code visual-regression skills found are pixel-test wrappers with no change scoping. — [ClaudSkills](https://claudskills.com/skills/playwright-visual-regression-suite/) (search-only)

### Inferences
- The open slot is the agent-side workflow: map the change, lock the existing interactive surface before the edit, run an actionability check after, and feed back only the broken selector. Each piece is a known technique; the combination is what is missing.
- Reuse: Playwright MCP snapshot/`browser_find` for the contract; Playwright `toHaveScreenshot` with `maxDiffPixelRatio` for pixel gates; `click({ trial: true })` for the overlay check; Meticulous's network-stub idea for backend independence.
- Avoid: depending on Lost Pixel; depending on any paid SaaS for the core loop.

### Gaps
- Exhaustive GitHub search for SKILL.md or plugin repos with "contract", "regression guard", or "preserve selectors" was not run.
- Whether impeccable or taste-skill ships a preservation rule: not checked in source.
- Whether a newer agent-native tool shipped in 2026 that the search index missed: not ruled out.
