---
name: guard
description: Use when the user asks for a UI change (restyle, redesign, refactor, new layout) in a project with Cartographer and wants existing features to keep working, e.g. "/cartographer:guard redesign the pricing page".
argument-hint: "<task>"
---

# Cartographer: guard

Make a UI change without losing existing controls. Run all commands in a shell (in Claude Code, the Bash tool). `<cart>` is the Cartographer plugin folder: `${CLAUDE_PLUGIN_ROOT}`. If that is not an absolute path (agents other than Claude Code leave it as written), use the folder two levels above this SKILL.md; in Antigravity that is normally `~/.gemini/config/plugins/cartographer`. Never put JSON on a command line.

**Never edit contract files (`<testDir>/**`) to make a check pass, and never add an `allow.json` entry for that purpose.**

1. **Root.** `<root>` is the nearest ancestor of the cwd containing `cartographer.config.json`. If none, run the `map` flow first.
2. **Files.** Find the component files the task names with a minimal search: Grep before Read, never read unrelated files. Call them the step-2 files.
3. **Scope.** Run `node "<cart>/scripts/scope.mjs" --root "<root>" <step-2 files>`. If it reaches no route and nothing is unmapped, say so and proceed (nothing to protect). Otherwise, before any edit, capture the missing contracts: `node "<cart>/scripts/run.mjs" --root "<root>" --mode update --files <step-2 files> --missing-only`.
4. **Allow list.** From the task, list the removals, renames and changes it explicitly asks for. Write `<root>/.cartographer/allow.json` with your file-writing tool: `[{"control": "<control id or accessible name from the delta/summary>", "change": "removed" | "renamed" | "changed"}]`, or `[]` when none (its presence marks an active guard run). Only changes the task explicitly asks for, or the user approves in step 6, may go in. Print a scope summary of at most 10 lines: routes, controls, allowed changes.
5. **Do the task**, using any design skill the user named. Tell every subagent you delegate to that Cartographer will check its UI edits.
6. **Check.** Run `node "<cart>/scripts/run.mjs" --root "<root>" --mode check --from-run all --files <step-2 files>`. This covers edits by subagents too. On exit 1, fix only what the delta names without undoing the feature, then re-check. At most 3 attempts. After 3: run `node "<cart>/scripts/run.mjs" --root "<root>" --clear-run all` first (so the Stop hook forces no more rounds), then show the remaining regressions with two options: fix by hand, or approve as intended (add to `allow.json`, re-run).
7. **Lock.** On pass, run `node "<cart>/scripts/run.mjs" --root "<root>" --mode update --from-run all --files <step-2 files> --clear-run all` to lock new controls (it covers every recorded edit, subagents included, and clears the run), delete `allow.json`, and report routes checked, controls locked, allowed changes.

Exit codes: 0 pass or nothing to check (no route reached, no edits), 1 regressions (delta printed), 2 not checked. On 2, read the printed reason (no contracts yet, Playwright missing, app unreachable, timeout, Playwright failure) and tell the user; never report not-checked as a pass.
