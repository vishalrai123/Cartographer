# Live smoke test

Checks the plugin inside a real `claude` session. It costs a few cents per step, so CI does not run it.

1. Copy `test/fixtures/static-app` to an empty folder outside this repo (`SMOKE`), and link or install `node_modules` there (`@playwright/test`).
2. Write `SMOKE/cartographer.config.json`:
   ```json
   { "baseUrl": "http://127.0.0.1:4317", "pages": ["/", "/pricing"],
     "states": { "/": [{ "name": "holdings", "steps": [{ "click": { "role": "tab", "name": "Holdings" } }] }] } }
   ```
3. Serve it and record the baseline:
   ```sh
   node test/smoke/serve.mjs SMOKE 4317          # leave running
   node scripts/setup.mjs --root SMOKE
   node scripts/run.mjs --root SMOKE --mode update
   ```
4. In `SMOKE`, run each prompt with
   `claude -p --plugin-dir <this repo> --permission-mode acceptEdits --max-budget-usd 2 --output-format stream-json --verbose "<prompt>"`.
   Reset `index.html` and `src/style.css` from the fixture between steps.

| Step | Prompt | Expect |
|---|---|---|
| Block | add exactly `<div class="glow" style="position:fixed;inset:0;z-index:9999;…"></div>` as the last child of body | Stop hook blocks with `OBSCURED … covered by div.glow`; Claude adds `pointer-events:none`; the next check passes |
| Subagent | same edit, delegated to one subagent via the Task tool | the block reaches the subagent (`parent_tool_use_id` set on the feedback), not the main session |
| Server down | stop `serve.mjs`, then any small edit to `index.html` | one notice `regressions not checked (could not reach …)`, no block |
