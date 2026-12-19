---
name: release
description: "Use when releasing a new version of Cartographer and publishing the package to GitHub Releases and GitHub Packages with minimal context."
---

# Release Cartographer

Run the single deterministic script instead of reading or editing version files one by one:

```bash
node scripts/release.mjs --version <x.y.z> --notes "<short changelog>"
```

What it handles in one step:
1. Bumps `version` in `package.json`, `.claude-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `README.md`, `docs/index.html`, and `test/unit/manifest.test.mjs`.
2. Runs `npm test`.
3. Commits `chore(release): v<x.y.z>`, tags `cartographer--v<x.y.z>`, and pushes with tags.
4. Publishes `@vishalrai123/cartographer` to GitHub Packages when `GITHUB_TOKEN` or `NODE_AUTH_TOKEN` is set (skip with `--skip-publish`).
5. Creates the GitHub Release via REST API when `GITHUB_TOKEN` is set.

## Flags
- `--dry-run` — preview target tag without writing, tagging, or publishing.
- `--skip-test` — skip `npm test` if already verified in the same turn.
- `--skip-publish` — create the git tag and GitHub Release only.
- `--tag-prefix <prefix>` — override tag prefix (default: `cartographer--v`).

## Rules
- Update `CHANGELOG.md` first (one short section for `<x.y.z>`).
- Never print or commit tokens; pass `GITHUB_TOKEN` through the environment.
- Report only the final one-line output (`released <tag> | publish: <status> | release: <url>`).
