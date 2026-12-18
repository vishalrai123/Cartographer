import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { loadConfig } from '../../scripts/lib/config.mjs';
import { buildGraph } from '../../scripts/lib/graph.mjs';
import { listRoutes } from '../../scripts/lib/routes.mjs';
import { computeScope } from '../../scripts/scope.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(here, '..', 'fixtures', 'next-app');
const TMP = path.join(here, '..', '.tmp');
const ts = createRequire(import.meta.url)('typescript');
const MODES = [['with ts', { ts }], ['without ts', { ts: null }]];

function copyFixture(name) {
  const dir = path.join(TMP, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}
const rm = (dir) => fs.rmSync(dir, { recursive: true, force: true });

test('listRoutes finds App Router pages, drops groups, fills samples', () => {
  const root = copyFixture('scope-list');
  try {
    assert.deepEqual(listRoutes(root, loadConfig(root)).routes, ['/', '/blog/hello', '/dash', '/pricing']);
  } finally { rm(root); }
});

test('missing sample omits the route with a warning; optional catch-all maps to parent', () => {
  const root = copyFixture('scope-nosample');
  try {
    fs.writeFileSync(path.join(root, 'cartographer.config.json'), '{}');
    fs.mkdirSync(path.join(root, 'src/app/docs/[[...parts]]'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src/app/docs/[[...parts]]/page.tsx'), 'export default () => null;');
    const r = listRoutes(root, loadConfig(root));
    assert.deepEqual(r.routes, ['/', '/dash', '/docs', '/pricing']);
    assert.equal(r.warnings.length, 1);
    assert.match(r.warnings[0], /\[slug\]/);
  } finally { rm(root); }
});

for (const [label, opts] of MODES) {
  test(`scope (${label})`, async (t) => {
    const root = copyFixture(`scope-${label.replace(' ', '-')}`);
    t.after(() => rm(root));
    const config = loadConfig(root);
    const scope = (files) => computeScope(root, files, config, opts);

    await t.test('Button via direct import and barrel', () => {
      const s = scope(['src/components/Button.tsx']);
      assert.deepEqual(s.routes, ['/', '/pricing']);
      assert.deepEqual(s.unmappedUi, []);
    });
    await t.test('dynamic import', () => assert.deepEqual(scope(['src/components/Chart.tsx']).routes, ['/dash']));
    await t.test('globals.css reaches every route via layout', () =>
      assert.deepEqual(scope(['src/app/globals.css']).routes, ['/', '/blog/hello', '/dash', '/pricing']));
    await t.test('states expand targets', () => {
      const s = scope(['src/app/page.tsx']);
      assert.deepEqual(s.targets, [{ route: '/', state: 'default' }, { route: '/', state: 'holdings' }]);
      assert.equal(s.missingContracts.length, 2);
    });
    await t.test('unmapped UI file falls back to all contracts', () => {
      const dir = path.join(root, 'tests/cartographer/contracts');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'root@default.json'), JSON.stringify({ route: '/', state: 'default' }));
      fs.writeFileSync(path.join(dir, 'pricing@default.json'), JSON.stringify({ route: '/pricing', state: 'default' }));
      const s = scope(['src/orphan.css']);
      assert.deepEqual(s.unmappedUi, ['src/orphan.css']);
      assert.deepEqual(s.targets.map((x) => x.route).sort(), ['/', '/pricing']);
      assert.deepEqual(s.missingContracts, []);
    });
    await t.test('cache: second build re-parses nothing', () => {
      buildGraph(root, opts);
      const again = buildGraph(root, opts);
      assert.equal(again.stats.parsed, 0);
      assert.ok(again.stats.total > 0);
    });
  });
}

test('graph speed: 2000 files', () => {
  const root = path.join(TMP, 'graph-speed');
  rm(root);
  try {
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    for (let i = 0; i < 2000; i++) {
      const dep = i < 1999 ? `import { v${i + 1} } from './f${i + 1}';\n` : '';
      fs.writeFileSync(path.join(root, `src/f${i}.ts`), `${dep}export const v${i} = ${i};\n`);
    }
    for (const [label, opts] of MODES) {
      rm(path.join(root, '.cartographer'));
      let t0 = performance.now();
      const g = buildGraph(root, opts);
      const cold = performance.now() - t0;
      assert.ok(g.importers.get('src/f1999.ts').has('src/f1998.ts'));
      t0 = performance.now();
      const g2 = buildGraph(root, opts);
      const warm = performance.now() - t0;
      assert.equal(g2.stats.parsed, 0);
      assert.ok(cold < 5000, `${label} cold ${cold}ms`);
      assert.ok(warm < 1000, `${label} cached ${warm}ms`);
    }
  } finally { rm(root); }
});

test('CLI prints JSON; config error exits 1', () => {
  const cli = path.join(here, '..', '..', 'scripts', 'scope.mjs');
  const root = copyFixture('scope-cli');
  try {
    const ok = spawnSync(process.execPath, [cli, '--root', root, '--list-routes']);
    assert.equal(ok.status, 0);
    assert.deepEqual(JSON.parse(ok.stdout).routes, ['/', '/blog/hello', '/dash', '/pricing']);
    const abs = spawnSync(process.execPath, [cli, '--root', root, path.join(root, 'src', 'components', 'Chart.tsx')]);
    assert.deepEqual(JSON.parse(abs.stdout).routes, ['/dash']);
    const bad = spawnSync(process.execPath, [cli, '--root', path.join(root, 'nope')]);
    assert.equal(bad.status, 1);
    assert.ok(JSON.parse(bad.stdout).error);
  } finally { rm(root); }
});
