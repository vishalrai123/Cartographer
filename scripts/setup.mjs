import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { isMain } from './lib/main.mjs';
import { CONFIG_FILE } from './lib/config.mjs';

const templates = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates');
const HEADER = '// cartographer-engine 0.1.0';
const CI = `jobs:
  cartographer:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test -c playwright.cartographer.config.mjs`;

// Folders up to two levels below root holding a package.json (a nested app such as site/).
function childApps(root) {
  const out = [];
  const walk = (dir, depth) => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (!e.isDirectory() || e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const d = path.join(dir, e.name);
      if (fs.existsSync(path.join(d, 'package.json'))) out.push(path.relative(root, d).split(path.sep).join('/'));
      if (depth < 2) walk(d, depth + 1);
    }
  };
  walk(root, 1);
  return out;
}

const firstLine = (f) => fs.readFileSync(f, 'utf8').split(/\r?\n/, 1)[0];

export function setup(root, { baseUrl, devCommand } = {}) {
  // Without a package.json this is not the app (e.g. a repo whose app lives in site/): write nothing.
  if (!fs.existsSync(path.join(root, 'package.json'))) return { error: `no package.json in ${root}; nothing written`, candidates: childApps(root) };
  const created = [], updated = [], notes = [];
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { /* unreadable package.json */ }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };

  const cfgPath = path.join(root, CONFIG_FILE);
  let testDir = 'tests/cartographer';
  if (!fs.existsSync(cfgPath)) {
    const port = deps.vite && !deps.next ? 5173 : 3000;
    const cfg = {
      baseUrl: baseUrl ?? `http://localhost:${port}`,
      devCommand: devCommand ?? (pkg.scripts?.dev ? 'npm run dev' : null),
      testDir, pages: [],
    };
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
    created.push(CONFIG_FILE);
  } else {
    try { testDir = JSON.parse(fs.readFileSync(cfgPath, 'utf8')).testDir ?? testDir; } catch { /* keep default */ }
  }

  const copy = (src, dest) => {
    const rel = path.relative(root, dest).split(path.sep).join('/');
    if (fs.existsSync(dest)) {
      if (firstLine(dest) === HEADER) return;
      updated.push(rel);
    } else created.push(rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  };
  for (const f of fs.readdirSync(path.join(templates, 'engine')).filter((n) => n.endsWith('.mjs')).sort()) copy(path.join(templates, 'engine', f), path.join(root, testDir, 'engine', f));
  copy(path.join(templates, 'cartographer.contracts.mjs'), path.join(root, testDir, 'cartographer.contracts.mjs'));
  copy(path.join(templates, 'playwright.cartographer.config.mjs'), path.join(root, 'playwright.cartographer.config.mjs'));

  const gi = path.join(root, '.gitignore');
  const cur = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
  if (!cur.split(/\r?\n/).some((l) => ['.cartographer', '.cartographer/'].includes(l.trim()))) {
    fs.writeFileSync(gi, cur + (cur && !cur.endsWith('\n') ? '\n' : '') + '.cartographer/\n');
    (cur ? updated : created).push('.gitignore');
  }

  let playwrightInstalled = true;
  try { createRequire(path.join(root, 'package.json')).resolve('@playwright/test/package.json'); } catch { playwrightInstalled = false; }
  if (!playwrightInstalled) notes.push('Install Playwright: npm i -D @playwright/test && npx playwright install chromium');
  notes.push(`GitHub Actions job:\n${CI}`);
  return { created, updated, playwrightInstalled, notes };
}

if (isMain(import.meta.url)) {
  const { values: a } = (await import('node:util')).parseArgs({ options: { root: { type: 'string' }, 'base-url': { type: 'string' }, 'dev-command': { type: 'string' } } });
  const r = setup(path.resolve(a.root ?? process.cwd()), { baseUrl: a['base-url'], devCommand: a['dev-command'] });
  console.log(JSON.stringify(r, null, 2));
  if (r.error) process.exitCode = 2;
}
