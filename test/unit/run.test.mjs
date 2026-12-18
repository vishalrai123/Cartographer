import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { runSpec, formatDelta } from '../../scripts/run.mjs';
import { setup } from '../../scripts/setup.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(repo, 'test', '.tmp', 'unit-run');
let n = 0;
function tmp(cfg = {}, pkg = {}) {
  const root = path.join(TMP, `p${process.pid}-${n++}`);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'cartographer.config.json'), JSON.stringify({ baseUrl: 'http://127.0.0.1:1', devCommand: 'x', ...cfg }));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg));
  return root;
}
const stub = (onSpawn) => (cmd, args, opts) => {
  const c = new EventEmitter();
  c.stdout = Object.assign(new EventEmitter(), { resume() {} }); c.stderr = new EventEmitter(); c.pid = undefined;
  onSpawn?.(c, opts);
  return c;
};
const reg = (o) => ({ route: '/', state: 'default', vp: 'desktop', control: 'c1', name: 'Refresh', reason: 'REMOVED', gating: true, ...o });
const writeResult = (opts, name, r) => {
  const dir = opts.env.CARTOGRAPHER_RESULTS_DIR;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ route: '/', state: 'default', controls: 3, effects: 1, ...r }));
};
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('targets env round-trips special characters', async () => {
  const root = tmp();
  const targets = [{ route: '/blog/[slug] (x)', state: 'default' }];
  let env;
  const res = await runSpec(root, { targets, spawnFn: stub((c, o) => { env = o.env; setImmediate(() => c.emit('close', 0)); }) });
  assert.deepEqual(JSON.parse(env.CARTOGRAPHER_TARGETS), targets);
  assert.equal(res.status, 'PASSED');
});

test('allow filtering, non-gating warnings', async () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, '.cartographer'));
  fs.writeFileSync(path.join(root, '.cartographer', 'allow.json'), JSON.stringify([{ control: 'refresh', change: 'removed' }]));
  const res = await runSpec(root, { spawnFn: stub((c, o) => {
    writeResult(o, 'a', { regressions: [reg({}), reg({ control: 'c2', name: 'Save' }), reg({ control: 'c3', name: 'Soft', reason: 'ARIA_DIFF', gating: false, detail: 'x' })] });
    setImmediate(() => c.emit('close', 1));
  }) });
  assert.equal(res.status, 'FAILED');
  assert.equal(res.allowed.length, 1);
  assert.deepEqual(res.regressions.map((r) => r.name), ['Save']);
  assert.equal(res.warnings.length, 1);
  assert.match(res.warnings[0], /ARIA_DIFF "Soft" — x/);
});

test('allowed-only regressions pass even when playwright exits 1', async () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, '.cartographer'));
  fs.writeFileSync(path.join(root, '.cartographer', 'allow.json'), JSON.stringify([{ control: 'c1', change: 'changed' }]));
  const res = await runSpec(root, { spawnFn: stub((c, o) => { writeResult(o, 'a', { regressions: [reg({ reason: 'HIDDEN' })] }); setImmediate(() => c.emit('close', 1)); }) });
  assert.equal(res.status, 'PASSED');
});

test('playwright failure with no results is NOT_CHECKED', async () => {
  const res = await runSpec(tmp(), { spawnFn: stub((c) => { setImmediate(() => { c.stderr.emit('data', 'boom\n'); c.emit('close', 1); }); }) });
  assert.equal(res.status, 'NOT_CHECKED');
  assert.match(res.reason, /^playwright failed: boom/);
});

test('formatDelta is compact', () => {
  const result = { regressions: [reg({ role: 'button' }), reg({ name: 'Save', detail: 'gone' })], warnings: [1, 2, 3, 4, 5].map((i) => `warn ${i}`) };
  const t = formatDelta(result, 1, 3);
  assert.match(t.split('\n')[0], /^Cartographer: 2 regression\(s\) \(attempt 1 of 3\)/);
  assert.equal(t.split('\n').filter((l) => l.startsWith('warn')).length, 3);
  assert.ok(t.length < 1200);
  assert.match(t, /@default \[desktop\] REMOVED button "Refresh"/);
});

test('unreachable baseUrl without devCommand is NOT_CHECKED fast', async () => {
  const root = tmp({ devCommand: null });
  const t0 = Date.now();
  const res = await runSpec(root, { spawnFn: stub() });
  assert.equal(res.status, 'NOT_CHECKED');
  assert.match(res.reason, /could not reach/);
  assert.ok(Date.now() - t0 < 4000);
});

test('missing Playwright is NOT_CHECKED', async () => {
  const root = path.join(path.parse(repo).root, 'cartographer-no-pw-' + process.pid);
  fs.mkdirSync(root, { recursive: true });
  try {
    fs.writeFileSync(path.join(root, 'cartographer.config.json'), '{"devCommand":"x"}');
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    const res = await runSpec(root, { spawnFn: stub() });
    assert.equal(res.reason, 'Playwright is not installed in this project; run /cartographer:map');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a hung child times out', async () => {
  const res = await runSpec(tmp(), { timeoutMs: 500, spawnFn: stub() });
  assert.equal(res.status, 'NOT_CHECKED');
  assert.equal(res.reason, 'timeout');
});

test('setup: config, idempotence, gitignore, header update', () => {
  const root = tmp();
  fs.rmSync(path.join(root, 'cartographer.config.json'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ dependencies: { next: '15' }, scripts: { dev: 'next dev' } }));
  const r1 = setup(root);
  assert.ok(r1.created.includes('cartographer.config.json'));
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'cartographer.config.json'), 'utf8'));
  assert.equal(cfg.baseUrl, 'http://localhost:3000');
  assert.equal(cfg.devCommand, 'npm run dev');
  assert.ok(r1.notes.some((s) => s.includes('npx playwright install --with-deps chromium')));
  const r2 = setup(root);
  assert.deepEqual([r2.created, r2.updated], [[], []]);
  assert.equal(fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split('\n').filter((l) => l === '.cartographer/').length, 1);
  const f = path.join(root, 'tests', 'cartographer', 'engine', 'contract.mjs');
  fs.writeFileSync(f, '// cartographer-engine 0.0.1\nold');
  const r3 = setup(root);
  assert.deepEqual(r3.updated, ['tests/cartographer/engine/contract.mjs']);
  assert.match(fs.readFileSync(f, 'utf8'), /cartographer-engine 0\.1\.0/);
});

test('setup: vite port', () => {
  const root = tmp();
  fs.rmSync(path.join(root, 'cartographer.config.json'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ devDependencies: { vite: '6' } }));
  setup(root);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'cartographer.config.json'), 'utf8')).baseUrl, 'http://localhost:5173');
});
