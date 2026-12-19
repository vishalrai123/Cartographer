#!/usr/bin/env node
// Low-context release & publish script for Cartographer.
// Usage: node scripts/release.mjs --version <x.y.z> [--notes "<text>"] [--dry-run] [--skip-publish] [--tag-prefix cartographer--v]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { values } = parseArgs({
  options: {
    version: { type: 'string' },
    notes: { type: 'string', default: '' },
    'dry-run': { type: 'boolean', default: false },
    'skip-publish': { type: 'boolean', default: false },
    'skip-test': { type: 'boolean', default: false },
    'tag-prefix': { type: 'string', default: 'cartographer--v' },
  },
});

const version = values.version?.replace(/^v/, '').trim();
if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error('error: --version <x.y.z> required');
  process.exit(2);
}

const tag = `${values['tag-prefix']}${version}`;
const dryRun = values['dry-run'];

function run(cmd, args, opts = {}) {
  const isWin = process.platform === 'win32';
  const bin = isWin && cmd === 'npm' ? 'npm.cmd' : cmd;
  const r = spawnSync(bin, args, { cwd: ROOT, encoding: 'utf8', shell: isWin && cmd === 'npm', ...opts });
  if (r.status !== 0) {
    console.error(`failed: ${cmd} ${args.join(' ')}\n${(r.stderr || r.stdout || '').trim()}`);
    process.exit(r.status || 1);
  }
  return (r.stdout || '').trim();
}

function updateJson(rel, fn) {
  const p = path.join(ROOT, rel);
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  fn(data);
  if (!dryRun) fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function replaceIn(rel, re, replacement) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) return;
  const src = fs.readFileSync(p, 'utf8');
  const next = src.replace(re, replacement);
  if (next !== src && !dryRun) fs.writeFileSync(p, next, 'utf8');
}

// 1. Bump versions in manifests, docs, and manifest test
updateJson('package.json', (d) => { d.version = version; });
updateJson('.claude-plugin/plugin.json', (d) => { d.version = version; });
updateJson('.antigravity-plugin/plugin.json', (d) => { d.version = version; });
replaceIn('test/unit/manifest.test.mjs', /assert\.equal\(plugin\.version, '[^']+'\)/, `assert.equal(plugin.version, '${version}')`);
replaceIn('README.md', /version-[0-9A-Za-z.-]+-/, `version-${version}-`);
replaceIn('docs/index.html', /<li class="ver">v[^<]+<\/li>/, `<li class="ver">v${version}</li>`);
replaceIn('docs/index.html', /Cartographer v[0-9A-Za-z.-]+ · MIT License/, `Cartographer v${version} · MIT License`);

// 2. Unit tests
if (!values['skip-test'] && !dryRun) {
  run('npm', ['test']);
}

if (dryRun) {
  console.log(`dry-run ok: would release ${tag} (${version})`);
  process.exit(0);
}

// 3. Commit, tag, push
const dirty = run('git', ['status', '--porcelain']);
if (dirty) {
  run('git', ['add', '-A']);
  run('git', ['commit', '-m', `chore(release): v${version}`]);
}
run('git', ['tag', '-a', tag, '-m', `Cartographer v${version}`]);
run('git', ['push', 'origin', 'HEAD', '--tags']);

// 4. Optional npm publish to GitHub Packages (requires NODE_AUTH_TOKEN or GITHUB_TOKEN)
let published = 'skipped';
const token = process.env.NODE_AUTH_TOKEN || process.env.GITHUB_TOKEN;
if (!values['skip-publish'] && token) {
  const npmrc = path.join(ROOT, '.npmrc.release.tmp');
  fs.writeFileSync(npmrc, `//npm.pkg.github.com/:_authToken=${token}\n@vishalrai123:registry=https://npm.pkg.github.com\n`, 'utf8');
  try {
    run('npm', ['publish', '--userconfig', '.npmrc.release.tmp']);
    published = 'ok';
  } finally {
    fs.rmSync(npmrc, { force: true });
  }
}

// 5. GitHub Release via REST API (when GITHUB_TOKEN is available)
let releaseUrl = 'skipped (no GITHUB_TOKEN)';
if (token) {
  const res = await fetch('https://api.github.com/repos/vishalrai123/Cartographer/releases', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'cartographer-release',
    },
    body: JSON.stringify({
      tag_name: tag,
      name: `Cartographer v${version}`,
      body: values.notes || `Release v${version}. See CHANGELOG.md for details.`,
      draft: false,
      prerelease: version.includes('-'),
    }),
  });
  const body = await res.json();
  if (!res.ok) {
    console.error(`github release failed (${res.status}): ${body.message || JSON.stringify(body)}`);
    process.exit(1);
  }
  releaseUrl = body.html_url;
}

console.log(`released ${tag} | publish: ${published} | release: ${releaseUrl}`);
