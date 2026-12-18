# Claude Code Plugin Format and Agent Skills Format (as of late 2026)

Research for building `cartographer-ui` as a plugin and skill. Sources are the official Claude Code docs (code.claude.com, fetched 2026-12-18), the agentskills.io specification, and the two local plugin caches. Items marked **UNCONFIRMED** could not be verified from the sources read.

## Key question 1: Plugin layout and `plugin.json`

### Takeaway
A plugin is a directory with optional `.claude-plugin/plugin.json`. Only `name` is required. Components (`skills/`, `commands/`, `agents/`, `hooks/hooks.json`, `.mcp.json`, `bin/`) live at the plugin root by default, not inside `.claude-plugin/`. Unknown top-level keys are stripped with a warning, so validate with `claude plugin validate`.

### Cited Findings
- Manifest is `.claude-plugin/plugin.json`; "Put every other plugin file at the plugin root, not inside `.claude-plugin/`. That includes `skills/`, `commands/`, and `hooks/`." — [Plugin manifest reference](https://code.claude.com/docs/en/plugins-reference)
- Only `name` is required (kebab-case, no spaces, `@`, `:`, or path separators). Other top-level fields: `$schema`, `displayName`, `version`, `description`, `author` (object; `name` required, `email`/`url` optional), `homepage`, `repository`, `license` (SPDX), `keywords`, `metadata` (free-form, ignored by Claude Code), `icon`, `documentationUrl`, `supportUrl`, `privacyPolicyUrl`, `termsOfServiceUrl` (directory listing only), `defaultEnabled` (default `true`), `engines` (`{"claude-code": ">=2.1.400"}`), `dependencies`, `network`, `userConfig`, `types`, `channels`, `skills`, `commands`, `agents`, `hooks`, `mcpServers`, `lspServers`, `outputStyles`, `workflows`, `experimental` (`themes`, `monitors`, `evals`). — [Plugin manifest reference](https://code.claude.com/docs/en/plugins-reference)
- `version`: "Setting it keeps users on that version until you change it." Not checked against semver. — same
- Namespacing: every component is prefixed with the plugin name (agent `reviewer` in plugin `deploy-tools` → `deploy-tools:reviewer`). Reserved names: anything starting `claude-`, `anthropic-`, `anthropics-`, `cc-plugin-` is an error. — same
- Default layout: `skills/<name>/SKILL.md`, `commands/*.md`, `agents/*.md`, `hooks/hooks.json`, `.mcp.json`, `.lsp.json`, `output-styles/`, `workflows/`, `themes/`, `monitors/monitors.json`, `bin/` (added to Bash tool PATH while enabled; claude.ai/Cowork does not install a plugin with a top-level `bin/`). A plugin with `SKILL.md` at its root and no `skills/` loads as a single skill. — same
- A `CLAUDE.md` at plugin root is NOT loaded as context; put instructions in a skill. — same
- Manifest key behavior: `skills` **adds** to the default `skills/` scan (accepts `"."`); `commands`, `agents`, `outputStyles`, `workflows` **replace** the default folder; `hooks`, `mcpServers`, `lspServers` **merge** with the default file. — same
- `${CLAUDE_PLUGIN_ROOT}`: absolute path of the installed plugin version; changes on update, so do not write state there. `${CLAUDE_PLUGIN_DATA}`: `~/.claude/plugins/data/<id>/`, persists across updates, use for `node_modules`, caches, generated state. `${CLAUDE_PROJECT_DIR}`: project root. — same
- Where `${...}` resolves: hook `command`/`args`; MCP `command`/`args`/`env`; skill, command and agent Markdown bodies. These variables are NOT present in the environment of Bash-tool commands run by Claude. — same
- Quoting: use exec form (`args` array) or quote the path in shell-form hooks (`"\"${CLAUDE_PLUGIN_ROOT}\"/scripts/x.sh"`). — same
- `userConfig` option fields: `type` (`string|number|boolean|directory|file`, required), `title` (required), `description` (required), `required`, `default`, `options` (string picker, needs Claude Code ≥ v2.1.271), `multiple`, `sensitive` (stored in credential store), `min`/`max`. Referenced as `${user_config.KEY}` in MCP/LSP config and skill/agent content, and exported to hook processes as `CLAUDE_PLUGIN_OPTION_<KEY>`. — same
- Validation: `claude plugin validate ./my-plugin` (add `--strict` for CI). — same

### Local reference: ponytail 5.3.3 (`C:\Users\Vishal\.claude\plugins\cache\ponytail\ponytail\5.3.3`)
- `.claude-plugin/plugin.json`: `name`, `version` (5.3.3), `description`, `author` {name,url}, `hooks` (array of two paths: `./hooks/claude-codex-hooks.json`, `./hooks/claude-band.json`), `types` (`./hooks/band/types.d.ts`), `userConfig` with `ledger` (boolean), `webhookUrl` (string), `webhookToken` (string, `sensitive: true`), `sendNames` (boolean). Note: `types` and `ledger`/`webhook*` are not in the docs' core field table as read; `types` is documented as a mod-only field. Treat them as ponytail-specific.
- `.claude-plugin/marketplace.json`: `name: "ponytail"`, `owner`, `plugins: [{ name, description, source: "./", category }]`. `source: "./"` means the plugin is the repo root.
- Other manifests in the same repo for other harnesses: `.codex-plugin/plugin.json` (adds `interface` block, `skills: "./skills/"`, `hooks: "./hooks/claude-codex-hooks.json"`), `.kimi-plugin`, `.devin-plugin`, `.qoder-plugin`, `.grok-plugin`, `.opencode`, `.cursor/rules`, `.windsurf/rules`, `.clinerules/ponytail.md`, `.kiro/steering`, `.agents/plugins/marketplace.json` + `.agents/rules/ponytail.md`, `AGENTS.md`, `gemini-extension.json`, `opencode.json`, `plugin.yaml`, `plugin.json` at root (`{"name": "ponytail"}` only). One repo, many harness manifests.
- Layout: `commands/*.toml` (six: ponytail, -audit, -debt, -gain, -help, -review), `skills/<name>/SKILL.md` (six skills), `hooks/` (JS hook scripts plus JSON wiring), `scripts/`, `benchmarks/`, `examples/`, `i18n/`.

### Local reference: superpowers 7.0.2 (`C:\Users\Vishal\.claude\plugins\cache\superpowers-marketplace\superpowers\7.0.2`)
- `.claude-plugin/plugin.json`: `name`, `description`, `version` ("7.0.2"), `author` {name,email}, `homepage`, `repository`, `license` (MIT), `keywords`. No `hooks` key: hooks are picked up from the default `hooks/hooks.json`.
- `.claude-plugin/marketplace.json`: `name: "superpowers-dev"`, `description`, `owner` {name,email}, `plugins: [{ name, description, version, source: "./", author }]`.
- Layout: `skills/` (14 skill dirs: brainstorming, diagnosing-superpowers, dispatching-parallel-agents, executing-plans, finishing-a-development-branch, receiving-code-review, requesting-code-review, subagent-driven-development, systematic-debugging, test-driven-development, using-git-worktrees, using-superpowers, verification-before-completion, writing-plans, writing-skills), `hooks/` (hooks.json, hooks-cursor.json, run-hook.cmd, session-start), `.claude-plugin/`, `.codex-plugin/`, `.agents/plugins/`, `.antigravity-plugin/`, `.cursor-plugin/`, `.devin-plugin/`, `.hermes-plugin/`, `.kimi-plugin/`, `.muse-plugin/`, `.opencode/`, `.pi/`, `docs/`, `tests/`, `scripts/`, `GEMINI.md`, `AGENTS.md`, `index.js`, `package.json`.
- Confirmed absent at top level: `commands/`, `agents/`, `.mcp.json`.
- Skill folders can carry helpers. Example: `skills/brainstorming/` has `SKILL.md`, `builder-check-prompt.md`, `visual-companion.md`, and `scripts/` (`helper.js`, `server.cjs`, `start-server.sh`, `stop-server.sh`, `frame-template.html`).
- Skill frontmatter in all 15 SKILL.md files uses only `name` and `description`, e.g. brainstorming: `description: "You MUST use this before any creative work..."`.

## Key question 2: Skills (SKILL.md frontmatter, slash commands, bundled scripts)

### Takeaway
Claude Code's SKILL.md frontmatter is a superset of the open Agent Skills spec. Only `name` and `description` are needed for the spec, and `description` is the main trigger signal. There is **no `triggers:` field**. Unknown keys are ignored silently, so a typo fails without error. Plugin skills become `/plugin-name:skill-name`.

### Cited Findings
- Claude Code SKILL.md fields (all optional; only `description` recommended): `name` (defaults to dir name; becomes the `/` command name), `description`, `when_to_use` (appended to description as extra trigger context), `argument-hint`, `arguments`, `disable-model-invocation` (`true` stops auto-loading), `user-invocable` (`false` hides from `/` menu), `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context` (`fork` runs in forked subagent), `agent` (subagent type when `context: fork`), `background`, `hooks` (skill-scoped hook definitions keyed by event), `paths` (glob patterns that activate the skill), `shell` (`bash` or `powershell` for `` !`cmd` `` injection), `metadata`, `license`, `compatibility`. — [Skills docs](https://code.claude.com/docs/en/skills)
- "There is no `triggers` field. Use `description` and `when_to_use` to control when Claude loads a skill." — same
- "Claude Code ignores unrecognized field names without reporting an error, so a misspelled field fails silently." — same
- Plugin skill namespacing: `my-plugin/skills/review/SKILL.md` → `/my-plugin:review`. A `name:` in frontmatter overrides the dir-name-based command name. — same
- Bundled scripts: `${CLAUDE_SKILL_DIR}` expands to the skill's own directory (for plugin skills, the skill subdirectory, not the plugin root). Example in body: `` Run `"${CLAUDE_SKILL_DIR}/scripts/render.sh" <csv-file>` `` and `allowed-tools: Bash("${CLAUDE_SKILL_DIR}/scripts/render.sh" *)`. Plugin skills also get `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}`. — same
- Discovery: `~/.claude/skills/<name>/SKILL.md` (personal), `.claude/skills/<name>/SKILL.md` (project), `<subdir>/.claude/skills/...` (nested), `--add-dir` dirs, `<plugin>/skills/<name>/SKILL.md`, and skills synced from claude.ai. Legacy `.claude/commands/*.md` still works. — same
- **UNCONFIRMED:** whether Claude Code scans `.agents/skills/`. The skills page does not list it. The `npx cartographer-ui init` idea that installs to `.agents/skills/cartographer/` would not be auto-discovered by Claude Code unless it is copied into `.claude/skills/` or used via a plugin. Verify before relying on it.
- Agent Skills spec (agentskills.io): required `name` (1–64 chars, lowercase `a-z0-9` and hyphens, no leading/trailing or double hyphen, must equal parent dir name) and `description` (1–1024 chars). Optional: `license`, `compatibility` (≤500 chars), `metadata` (string→string map), `allowed-tools` (space-separated string, experimental, e.g. `Bash(git:*) Bash(jq:*) Read`). Optional dirs: `scripts/`, `references/`, `assets/`. Keep `SKILL.md` under 500 lines; keep file references one level deep. Validate with `skills-ref validate ./my-skill`. — [Agent Skills specification](https://agentskills.io/specification)
- **Spec vs Claude Code gap:** spec `allowed-tools` is a space-separated string. Claude Code examples use the same form. Claude Code's `arguments`, `when_to_use`, `user-invocable`, `model`, `context`, `hooks` etc. are not in the spec, and other harnesses will ignore them.

### Local reference: how the ponytail skills are wired
- `skills/ponytail/SKILL.md` frontmatter: `name: ponytail`, `description` (multi-line `>`), `argument-hint: "[lite|full|ultra|off]"`, `license: MIT`. It is invoked as `/ponytail:ponytail` and also has a `commands/ponytail.toml` (`description`, `prompt` with `{{args}}`) for harnesses that use TOML commands.

## Key question 3: Hooks

### Takeaway
Hook config is `hooks/hooks.json` (plugin) or the same `hooks` object in `settings.json`. Three levels: event → matcher group → handler array. Matchers are exact strings, `|`/`,` lists, or JS regexes depending on characters. A hook steers Claude by exit code 2 (stderr) or by JSON on stdout (exit 0). `Stop` has a loop risk; guard with `stop_hook_active`.

### Cited Findings
- Plugin file shape (wrapper required): `{ "hooks": { "<Event>": [ { "matcher": "...", "hooks": [ { "type": "command", "command": "...", "timeout": 15 } ] } ] } }`. A hooks file with only the event map and no `"hooks"` wrapper fails to load. Inline hooks in `plugin.json` take the bare event map. — [Plugin manifest reference](https://code.claude.com/docs/en/plugins-reference)
- Handler fields: `type` (`command|http|mcp_tool|prompt|agent`), `if` (permission-rule syntax such as `"Bash(git *)"`, only for PreToolUse/PostToolUse/PostToolUseFailure/PermissionRequest/PermissionDenied/PreSkillShellCommand), `timeout` (seconds), `statusMessage`, `once` (skill frontmatter only), `command`, `args` (exec form, no shell), `async`, `asyncRewake`, `shell` (`bash|powershell`), `onFailure` (`continue|block`, v2.1.295+), `url`/`headers`/`allowedEnvVars` (http), `server`/`tool`/`input` (mcp_tool), `prompt`/`model` (prompt/agent). — [Hooks reference](https://code.claude.com/docs/en/hooks)
- Default timeouts: command/http/mcp_tool **600 s**; prompt **30 s**; agent **60 s**; UserPromptSubmit 30 s; SessionEnd shares 1.5 s. The `timeout` field is in seconds. — same
- Events (per docs): `SessionStart` (matcher: `startup|resume|clear|compact|fork`), `Setup`, `UserPromptSubmit` (no matcher), `UserPromptExpansion`, `PreSkillShellCommand`, `PreToolUse` (tool name), `PermissionRequest`, `PermissionDenied`, `PostToolUse` (tool name), `PostToolUseFailure`, `PostToolBatch`, `Notification`, `MessageDisplay`, `SubagentStart` (agent type), `SubagentStop` (agent type), `TaskCreated`, `TaskCompleted`, `Stop`, `StopFailure`, `Interrupt`, `TeammateIdle`, `InstructionsLoaded`, `ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `WorktreeCreate`, `WorktreeRemove`, `PreCompact`, `PostCompact`, `PreModelSwitch`, `PostModelSwitch`, `Elicitation`, `ElicitationResult`, `SessionEnd`. — same
- Matcher syntax: `"*"`, `""`, or omitted = match all. Only letters/digits/`_`/`-`/space/`,`/`|` = exact string or list (`Edit|Write`). Any other character = unanchored JavaScript regex (`Edit.*` also matches `NotebookEdit`; use `^...$` for whole-string). `matcher` on an event that ignores matchers is silently dropped. MCP tools are `mcp__<server>__<tool>`; plugin-bundled servers `mcp__plugin_<plugin>_<server>__<tool>`. — same
- `Edit|Write|MultiEdit` is valid syntax, but **UNCONFIRMED** that `MultiEdit` is a current tool name. Use `Edit|Write` and verify with a test run if you need it. The docs' own example is `Write|Edit`.
- Common stdin JSON (all command hooks): `session_id`, `transcript_path`, `cwd`, `permission_mode` (`default|plan|acceptEdits|auto|dontAsk|bypassPermissions`), `hook_event_name`, `prompt_id`, `scratchpad_dir`, `effort` {level}, `agent_id` and `agent_type` (inside subagents). — same
- PreToolUse adds `tool_name`, `tool_input`, `tool_use_id`. For Bash, `tool_input.command`. — same
- PostToolUse adds `tool_name`, `tool_input` (for Write: `file_path`, `content`), `tool_response`, `tool_use_id`, `duration_ms`. So the edited path is `tool_input.file_path`. — [Hooks reference](https://code.claude.com/docs/en/hooks) (example payload in the PostToolUse section; the Write example was confirmed, Edit's field name is assumed to match)
- UserPromptSubmit adds `prompt`, optional `session_title`, `attachments` (v2.1.348+). SessionStart adds `source` (`startup|resume|clear|compact|fork`), optional `model`, `agent_type`, `session_title`. — same
- Stop input: `stop_hook_active`, `last_assistant_message` (use this, not `transcript_path`, for the final message), `background_tasks`, `session_crons`, plus common fields. SubagentStop input: `stop_hook_active`, `agent_id`, `agent_type`, `agent_transcript_path`, `last_assistant_message`. — same
- Exit codes: **0** = success; stdout is parsed as JSON if it is one object; plain stdout becomes context on UserPromptSubmit, UserPromptExpansion, SessionStart, PostModelSwitch. **2** = blocking; stderr is the reason. Effect by event: PreToolUse blocks the tool call; UserPromptSubmit blocks the prompt; Stop, SubagentStop, TeammateIdle prevent stopping and continue; PostToolUse/PostToolUseFailure show stderr to Claude (tool already ran); PermissionRequest is not read for exit code (use `decision`); Notification and Setup ignore the exit code. **Other** = non-blocking error. — same
- JSON output (exit 0, print only the JSON object): universal `continue` (default true; `false` stops Claude's turn; does NOT block PreToolUse, use `permissionDecision: "deny"`), `stopReason`, `systemMessage` (user-visible warning), `suppressOutput` (no effect), `terminalSequence`. Top-level `decision` + `reason` apply to UserPromptSubmit, UserPromptExpansion, PostToolUse, PostToolUseFailure, PostToolBatch, Stop, SubagentStop, ConfigChange, PreCompact. `hookSpecificOutput` requires `hookEventName`; fields include `additionalContext` (injected as system reminder; over 10,000 chars is saved to file with a 2,000-char preview), `permissionDecision` (`"deny"` for PreToolUse), `permissionDecisionReason`, `retry` (PermissionDenied), `suppressOriginalPrompt` (UserPromptSubmit). — same
- PostToolUse feedback: `decision: "block"` + `reason` adds the reason beside the tool result; Claude still sees the original output unless `updatedToolOutput` is set. — [Hooks reference](https://code.claude.com/docs/en/hooks) (second fetch)
- Stop block: `{"decision": "block", "reason": "..."}` keeps Claude working; exit 2 does the same with stderr as the reason. `hookSpecificOutput.additionalContext` on Stop gives non-error feedback that continues the conversation. — same
- **Loop guard:** the docs say to check `stop_hook_active` ("true when Claude Code is already continuing as a result of a stop hook. Check this value... to avoid blocking on a condition that will never resolve"). There is also a built-in cap: after 8 consecutive stop-hook continuations, Claude Code overrides the next block and ends the turn. The counter resets when Claude calls a tool. `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` raises the cap. — same
- Minimal loop guard: `if [ "$(echo "$INPUT" | jq -r '.stop_hook_active')" = "true" ]; then exit 0; fi`. — same
- `SubagentStart` supports `hookSpecificOutput.additionalContext` only (context-only, cannot block). — same
- Matching hooks run in parallel; duplicate handlers across settings files run once. `disableAllHooks` in settings turns hooks off. `/hooks` lists configured hooks read-only. — same
- **UNCONFIRMED:** the `hookSpecificOutput` fields for PreToolUse `updatedInput` (not read). The rest of the PreToolUse section was not fetched.

### Local reference: hook wiring in ponytail and superpowers
- Ponytail `hooks/claude-codex-hooks.json` (no `"hooks"`-only top-level; wrapped correctly): `SessionStart` (matcher `startup|resume|clear|compact`), `SubagentStart` (no matcher), `UserPromptSubmit`. Each runs `node -e "require(require('path').join(process.env.CLAUDE_PLUGIN_ROOT.split(String.fromCharCode(92)).join('/'), 'hooks/ponytail-activate.js'))"` with `timeout: 15`, `statusMessage`. The backslash-to-slash conversion is needed on Windows. Scripts read JSON from stdin and always `process.exit(0)`. They emit `hookSpecificOutput.additionalContext` with `hookEventName`.
- Ponytail `hooks/claude-band.json`: `"hooks": {}` plus a `"modules": ["./band/register.tsx"]` key. Shows a non-standard key used by this plugin for its UI module; not in the docs read.
- Superpowers `hooks/hooks.json`: `SessionStart`, matcher `startup|clear|compact`, command `"\"${CLAUDE_PLUGIN_ROOT}/hooks/run-hook.cmd\" session-start"`, plus `powershell` and `shell: "bash"` keys, `async: false`. `run-hook.cmd` is a polyglot: cmd.exe runs the batch part, which finds Git Bash and calls the extensionless `session-start` script. Extensionless names avoid Claude Code's Windows `.sh` auto-prefixing with bash.
- `session-start` emits `hookSpecificOutput.additionalContext` when `CLAUDE_PLUGIN_ROOT` is set, and top-level `additionalContext` for other hosts.

## Key question 4: Distribution, marketplace.json, versioning, cross-agent

### Takeaway
A repo with `.claude-plugin/marketplace.json` is a marketplace. A plugin with `source: "./"` makes the repo root the plugin, so one repo can be both a marketplace and a plugin, as both local examples do. Users run `/plugin marketplace add owner/repo` then `/plugin install name@marketplace`. Cross-agent reuse is possible but needs one manifest per harness; `AGENTS.md` is the shared instruction file, not a plugin format.

### Cited Findings
- Marketplace file: `.claude-plugin/marketplace.json`. Required: `name`, `owner`, `plugins` (array). Each plugin entry requires `name` and `source`; optional `description`, `version`, `category`, `strict` (default `true`), `displayName`, `defaultEnabled`, plus any manifest field. — [Create a marketplace](https://code.claude.com/docs/en/plugin-marketplaces)
- Source forms: relative path string (`"./plugins/my-plugin"` or `"./"`, must start `./`, no `..`); `{"source":"github","repo":"owner/repo"}`; `{"source":"git-subdir","url":"owner/repo","path":"tools/x"}`; also `url` (git URL), `archive` (zip over HTTPS), `npm`, `command`. Pin git sources with `ref` or `sha`. — same
- Commands (from the marketplace doc): `claude plugin marketplace add <owner>/<repo>` (or a local path), `claude plugin install <plugin>@<marketplace>`, `claude plugin list`, `claude plugin details <name>`, `claude plugin validate <dir>`, `claude plugin marketplace remove <name>`. In-session: `/plugin` menu and `/reload-plugins`. **UNCONFIRMED:** exact in-session `/plugin marketplace update` syntax; not fetched.
- Entry name must match manifest name in practice. If they differ, install by manifest name fails with `Plugin "<manifest-name>" not found in marketplace "<marketplace>"`. Keep them identical. — same
- Versioning: `plugin.json` `version` wins over the marketplace entry's `version`. A pinned `version` means users stay on it until it changes. Local-path marketplaces read files directly, so edits show up at session start or on `/reload-plugins` without a version bump. Hosted marketplaces copy into the plugin cache, so users need a version bump to receive changes. — [Plugin manifest reference](https://code.claude.com/docs/en/plugins-reference), [Create a marketplace](https://code.claude.com/docs/en/plugin-marketplaces)
- Cache location: plugin copies live under `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/`. The local folders confirm this layout (`cache\ponytail\ponytail\5.3.3`, `cache\superpowers-marketplace\superpowers\7.0.2`). Data survives updates in `~/.claude/plugins/data/<id>/`.
- Reserved marketplace names: `claude-plugins-official` and other official Anthropic names are refused. Pick a unique marketplace `name`.
- Cross-agent: the ponytail repo ships Codex, Kimi, Devin, Qoder, Grok, OpenCode, Cursor, Windsurf, Cline, Kiro, Copilot, Gemini and Pi manifests side by side with the Claude ones. Superpowers ships Codex, Cursor, Antigravity, Devin, Hermes, Kimi, Muse, OpenCode and Pi manifests plus `GEMINI.md` and `AGENTS.md`. That is the practical pattern: one core skill set, one thin manifest per harness.
- AGENTS.md (agents.md): plain Markdown, no required fields. Agents read the nearest file in the tree, and the closest one wins; explicit chat prompts override it. Named as supported by Cursor, Codex, Gemini CLI (via `.gemini/settings.json` context file name) and Aider. The page does **not** mention Claude Code or Agent Skills. — [agents.md](https://agents.md/)
- **Gap:** I did not confirm from primary sources that Claude Code reads `AGENTS.md` directly. The Claude Code convention is `CLAUDE.md`. Verify before relying on it.

### Inferences
- The `cartographer-ui` repo can be a single repo that is a Claude Code marketplace (`.claude-plugin/marketplace.json` with `source: "./"`) and also contains `skills/` at the root, which is how ponytail and superpowers are laid out.
- For Cursor/Codex/Gemini, the cheapest path is an `AGENTS.md` at repo root plus the skill directory, with a manifest per harness added later. This is inference from the ponytail and superpowers layouts, not a confirmed Cursor/Codex spec.
- The npm `bin/cli.js` in the GitHub-skill layout is a separate install path. It is not part of the Claude Code plugin format; the plugin format needs no npm package.

### Gaps
- Exact stdin schema for PreToolUse/PostToolUse on `Edit` (only `Write` was confirmed as `tool_input.file_path`). Verify with a logging hook.
- Whether `MultiEdit` is still a tool name (UNCONFIRMED).
- Whether `.agents/skills/` is scanned by Claude Code (UNCONFIRMED; not listed in the skills discovery table).
- Whether Claude Code reads `AGENTS.md` (UNCONFIRMED; not in the docs read).
- `claude plugin marketplace update` syntax and in-session command names (not confirmed).
- `hooks/hooks.json` default `timeout` for command hooks is documented as 600 s. Ponytail sets 15 s explicitly; this is safe.
- The `ponytail` `claude-band.json` `modules` key is not documented in the pages read.

## Key question 5: Plugin-provided MCP servers (`.mcp.json`)

### Takeaway
Only useful if `cartographer` later needs a long-running Playwright server. The `capture-contract.js` / `run-guard.js` design can run as plain `node` hook or skill scripts without MCP.

### Cited Findings
- Default file `.mcp.json` at plugin root. Also `mcpServers` in `plugin.json` takes a path, a bundle (`.mcpb`/`.dxt`), a URL bundle, or an inline map. Server names declared later replace earlier ones. — [Plugin manifest reference](https://code.claude.com/docs/en/plugins-reference)
- Inline example from docs: `"mcpServers": { "deploy-api": { "command": "node", "args": ["${CLAUDE_PLUGIN_ROOT}/server.js"] } }`. `${CLAUDE_PLUGIN_ROOT}` resolves in MCP stdio `command`, `args`, `env`. — same
- MCP tool names exposed to the agent are `mcp__plugin_<plugin>_<server>__<tool>`. — [Hooks reference](https://code.claude.com/docs/en/hooks)

### Gaps
- Not fetched: the full `mcp.md` server config field list (`type`, `url`, `headers`).

## Recommended build shape for `cartographer-ui` (derived from the above)

- Repo root: `.claude-plugin/plugin.json` (`name: "cartographer-ui"`, `version`, `description`, `author`, `license`, `keywords`), `.claude-plugin/marketplace.json` (`source: "./"`), `skills/ui-new-feature-regression/SKILL.md` (so the command is `/cartographer-ui:ui-new-feature-regression`), `hooks/hooks.json` for the `Stop` loop guard, `PostToolUse` on `Edit|Write`, and `SessionStart` if needed. Put scripts in `skills/ui-new-feature-regression/scripts/` and reference them with `${CLAUDE_SKILL_DIR}`.
- Do not use a `triggers:` field. Put trigger phrases in `description` and `when_to_use`.
- For the Stop hook, read `stop_hook_active` and exit 0 if `true`. Keep the `run-guard` retry count below Claude Code's 8-continuation cap.
- Validate with `claude plugin validate ./cartographer-ui --strict` before publishing.

## Sources read
- https://code.claude.com/docs/en/plugins-reference (manifest reference)
- https://code.claude.com/docs/en/hooks (hooks reference; three chunks read)
- https://code.claude.com/docs/en/skills (skills)
- https://code.claude.com/docs/en/plugin-marketplaces (marketplace create/host)
- https://agentskills.io/specification (Agent Skills spec)
- https://agents.md/ (AGENTS.md)
- Local: `C:\Users\Vishal\.claude\plugins\cache\ponytail\ponytail\5.3.3\` and `C:\Users\Vishal\.claude\plugins\cache\superpowers-marketplace\superpowers\7.0.2\`

Tool calls used: about 14 (within the 15 limit).
