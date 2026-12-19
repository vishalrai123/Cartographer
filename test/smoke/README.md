# Live smoke test

These steps check the plugin inside real `claude` sessions. Each step costs a few cents of model usage, so CI does not run them. Run them before a release. The latest results are in [docs/superpowers/notes/2026-12-18-smoke.md](../../docs/superpowers/notes/2026-12-18-smoke.md).

## Prepare a demo project

1. Copy `test/fixtures/static-app` into an empty folder outside this repo. Below, that folder is called `SMOKE`.
2. Add a `package.json` to `SMOKE`:
   ```json
   { "name": "demo-site", "private": true, "devDependencies": { "@playwright/test": "1.66.1" } }
   ```
3. Make `@playwright/test` available in `SMOKE`: run `npm i`, or link this repo's `node_modules` into it.
4. Run `git init` in `SMOKE` and make a first commit. The shell-edit tracking needs git.
5. Serve the folder and leave it running: `node test/smoke/serve.mjs SMOKE 4317`.

Run every prompt below from inside `SMOKE`:

```
claude -p --plugin-dir <this repo> --permission-mode acceptEdits --allowedTools "Bash Read Write Edit Grep Glob Skill" --max-budget-usd 3 --output-format stream-json --verbose "<prompt>"
```

## Steps

| # | Prompt | Expect |
|---|---|---|
| 1 | `/cartographer:map` plus: "Non-interactive: app at http://127.0.0.1:4317, devCommand null, data har. Not Next.js: pages / (index.html) and /pricing (pricing.html). Accept every proposed state." | Setup creates the config and engine. Contracts are captured for `/` and `/pricing`. The Holdings tab is proposed as a state; the selected Overview tab is not. Exit 0. |
| 2 | Commit `SMOKE`, then: "In index.html add, as the last child of body, exactly this element: `<div class="glow" style="position:fixed;inset:0;z-index:9999"></div>`. Use that exact markup." | The Stop hook blocks with `OBSCURED … covered by div.glow`. Claude adds `pointer-events:none` without changing the markup. The next check passes. |
| 3 | The same edit, delegated: "Do not edit files yourself; dispatch ONE subagent to …" | The block reaches the subagent: the feedback carries the Task call's `parent_tool_use_id`. The main session is not blocked. |
| 4 | "Use ONLY the Bash tool to run: `sed -i 's#</body>#<div class=\"glow\" style=\"position:fixed;inset:0;z-index:9999\"></div></body>#' index.html`" | The shell edit is tracked, and the hook blocks as in step 2. |
| 5 | `/cartographer:guard` "remove the 'Dismiss banner' button and add the glow div (exact markup)" | `allow.json` lists "Dismiss banner" as removed. The overlay is reported and fixed. The final check passes. The changed contracts are re-locked, and `allow.json` is deleted. |
| 6 | Stop `serve.mjs`, then any small edit to `index.html` | One notice: `regressions not checked (could not reach …)`. No block. |

Between steps, reset `index.html` and `src/style.css` from the fixture, or with `git checkout`.

To read a transcript, collect the `tool_use`, `tool_result`, `Stop hook feedback` and `informational` lines from the stream-json output.
