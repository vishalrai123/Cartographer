---
name: guard
description: Use when the user asks for a UI change (restyle, redesign, refactor, new layout) in a project with Cartographer and wants existing features to keep working, e.g. "/cartographer:guard redesign the pricing page".
argument-hint: "<task>"
---

# Cartographer: guard

Make a UI change without losing existing controls. **Never edit contract files (`tests/cartographer/**`) to make a check pass.**

1. **Config.** If `<root>/cartographer.config.json` is missing, run the `map` flow for the routes the task touches.
2. **Targets.** Find the component files the task names with a minimal search: Grep before Read, never read unrelated files.
3. **Scope.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/scope.mjs" --root "<root>" <files>`. If `missingContracts` is non-empty, capture them **before any edit**: `node "${CLAUDE_PLUGIN_ROOT}/scripts/run.mjs" --root "<root>" --mode update --targets '<targets json>'`.
4. **Allow list.** From the task, list intended removals, renames and changes. Always write `<root>/.cartographer/allow.json` (`[]` when none; its presence marks an active guard run). Print a scope summary of at most 10 lines: routes, controls, allowed changes.
5. **Do the task**, using any design skill the user named. Tell every subagent you delegate to that Cartographer will check its UI edits.
6. **Check.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/run.mjs" --root "<root>" --mode check --from-run main --clear-run main`. On failure, fix only what the delta names without undoing the feature, then re-check. At most 3 attempts. After 3, stop and show the remaining regressions with two options: fix by hand, or approve as intended (add to `allow.json`, re-run).
7. **Lock.** On pass, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/run.mjs" --root "<root>" --mode update --targets '<scope targets json>'` to lock new controls, delete `allow.json`, and report routes checked, controls locked, allowed changes.

Exit code 2 from `run.mjs` means not checked (app unreachable): say so, never claim a pass.
