import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { runSpec, formatDelta, summarize } from '../../scripts/run.mjs';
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
  assert.equal(res.status, 'NOT_CHECKED'); // exit 0 but the target produced no result
  assert.match(res.reason, /\/blog\/\[slug\] \(x\)@default/);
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

const T2 = [{ route: '/a', state: 'default' }, { route: '/b', state: 'default' }];
function allowTmp() {
  const root = tmp();
  fs.mkdirSync(path.join(root, '.cartographer'));
  fs.writeFileSync(path.join(root, '.cartographer', 'allow.json'), JSON.stringify([{ control: 'c1', change: 'changed' }]));
  return root;
}
const two = (rs, code = 1) => stub((c, o) => { rs.forEach((r, k) => writeResult(o, 'r' + k, r)); setImmediate(() => c.emit('close', code)); });

test('allowed-only results for all targets + exit 1 -> PASSED', async () => {
  const res = await runSpec(allowTmp(), { targets: T2, spawnFn: two([{ route: '/a', regressions: [reg({ reason: 'HIDDEN' })] }, { route: '/b' }]) });
  assert.equal(res.status, 'PASSED');
});

test('1 of 2 targets clean + exit 1 -> NOT_CHECKED naming the missing one', async () => {
  const res = await runSpec(tmp(), { targets: T2, spawnFn: two([{ route: '/a' }]) });
  assert.equal(res.status, 'NOT_CHECKED');
  assert.match(res.reason, /^playwright failed for \/b@default/);
});

test('1 of 2 with a gating regression -> FAILED with not-checked warning', async () => {
  const res = await runSpec(tmp(), { targets: T2, spawnFn: two([{ route: '/a', regressions: [reg({ route: '/a' })] }]) });
  assert.equal(res.status, 'FAILED');
  assert.ok(res.warnings.includes('not checked: /b@default'));
});

test('unreadable results file counts as unchecked', async () => {
  const res = await runSpec(tmp(), { spawnFn: stub((c, o) => { fs.mkdirSync(o.env.CARTOGRAPHER_RESULTS_DIR, { recursive: true }); fs.writeFileSync(path.join(o.env.CARTOGRAPHER_RESULTS_DIR, 'x.json'), '{'); setImmediate(() => c.emit('close', 0)); }) });
  assert.equal(res.status, 'NOT_CHECKED');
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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cartographer-no-pw-'));
  try {
    fs.writeFileSync(path.join(root, 'cartographer.config.json'), '{"devCommand":"x"}');
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    const res = await runSpec(root, { spawnFn: stub() });
    assert.equal(res.status, 'NOT_CHECKED');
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

test('setup: no package.json -> writes nothing, lists nested apps', () => {
  const root = path.join(TMP, `outer-${process.pid}-${n++}`);
  fs.mkdirSync(path.join(root, 'site'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules', 'dep'), { recursive: true });
  fs.writeFileSync(path.join(root, 'site', 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'node_modules', 'dep', 'package.json'), '{}');
  const r = setup(root);
  assert.match(r.error, /no package\.json/);
  assert.deepEqual(r.candidates, ['site']);
  assert.deepEqual(fs.readdirSync(root).sort(), ['node_modules', 'site']);
});

test('setup: vite port', () => {
  const root = tmp();
  fs.rmSync(path.join(root, 'cartographer.config.json'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ devDependencies: { vite: '6' } }));
  setup(root);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'cartographer.config.json'), 'utf8')).baseUrl, 'http://localhost:5173');
});

// ---- CLI ----
const RUN = path.join(repo, 'scripts', 'run.mjs');
function cliProject() {
  const root = path.join(TMP, `with space ${process.pid}-${n++}`);
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'x.js'), '');
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'cartographer.config.json'), JSON.stringify({ baseUrl: 'http://127.0.0.1:1', routes: { 'src/x.js': ['/x'] } }));
  return root;
}
const cli = (args) => spawnSync(process.execPath, [RUN, ...args], { encoding: 'utf8', timeout: 30000 });

test('CLI --files: no contracts -> not checked (2); update --missing-only reaches the runner', () => {
  const root = cliProject();
  const a = cli(['--root', root, '--files', 'src/x.js', path.join(root, 'src', 'x.js')]);
  assert.equal(a.status, 2, a.stdout + a.stderr);
  assert.match(a.stdout, /not checked \(no contracts yet for \/x; run \/cartographer:map\)/);
  const b = cli(['--root', root, '--mode', 'update', '--missing-only', '--files', 'src/x.js']);
  assert.equal(b.status, 2, b.stdout + b.stderr);
  assert.match(b.stdout, /^Cartographer: not checked \(.+\)/);
});

test('CLI --files with an unrelated file reaches no route', () => {
  const root = cliProject();
  const r = cli(['--root', root, '--files', 'README.md']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /nothing to check \(no route reached/);
});

test('CLI --targets-file [] and --from-run without edits', () => {
  const root = cliProject();
  fs.writeFileSync(path.join(root, 't.json'), '[]');
  assert.match(cli(['--root', root, '--targets-file', path.join(root, 't.json')]).stdout, /nothing to check/);
  const r = cli(['--root', root, '--from-run', 'all']);
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), 'Cartographer: nothing to check (no edits recorded)');
});

test('CLI --from-run all unions runs; --clear-run standalone clears', () => {
  const root = cliProject();
  fs.mkdirSync(path.join(root, '.cartographer'));
  fs.writeFileSync(path.join(root, '.cartographer', 'run-main.json'), JSON.stringify({ files: ['src/x.js'] }));
  fs.writeFileSync(path.join(root, '.cartographer', 'run-a1.json'), JSON.stringify({ files: [] }));
  assert.match(cli(['--root', root, '--from-run', 'all']).stdout, /no contracts yet/); // run files were read
  assert.equal(fs.existsSync(path.join(root, '.cartographer', 'run-main.json')), false); // cleared when nothing can be checked
  fs.writeFileSync(path.join(root, '.cartographer', 'run-main.json'), JSON.stringify({ files: [] }));
  const c = cli(['--root', root, '--clear-run', 'all']);
  assert.equal(c.status, 0);
  assert.equal(c.stdout.trim(), 'Cartographer: cleared run all');
  assert.equal(fs.existsSync(path.join(root, '.cartographer', 'run-main.json')), false);
});

test('CLI rejects a bad --mode', () => {
  const r = cli(['--root', cliProject(), '--mode', 'nope']);
  assert.equal(r.status, 2);
});

test('CLI --files works through PowerShell', { skip: process.platform !== 'win32' }, () => {
  const root = cliProject();
  const q = (x) => `'${x.replace(/'/g, "''")}'`;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', `& ${q(process.execPath)} ${q(RUN)} --root ${q(root)} --files src/x.js ${q(path.join(root, 'src', 'x.js'))}; exit $LASTEXITCODE`], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout, /no contracts yet/);
});

// ---- round 2 ----
test('summarize: pages capped at 10, candidates and warnings kept after', () => {
  const summary = Array.from({ length: 12 }, (_, i) => ({ route: `/r${i}`, state: 'default', controls: 2, effects: 1 }));
  const candidates = Array.from({ length: 11 }, (_, i) => ({ kind: 'tab', name: `T${i}`, locator: { role: 'tab', name: `T${i}` } }));
  const out = summarize({ summary, candidates, warnings: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] }, 'update', ['unmapped UI file: a.js']).split('\n');
  assert.equal(out.filter((l) => l.startsWith('locked')).length, 10);
  assert.equal(out.filter((l) => l.startsWith('candidate')).length, 10);
  assert.equal(out.find((l) => l.startsWith('candidate')), 'candidate tab "T0" {"role":"tab","name":"T0"}');
  assert.deepEqual(out.slice(-6), ['w1', 'w2', 'w3', 'w4', 'w5', 'unmapped UI file: a.js']);
});

test('candidates duplicated across results files are listed once', async () => {
  const cand = { kind: 'menu', name: 'Options', locator: { role: 'button', name: 'Options' } };
  const res = await runSpec(tmp(), { targets: T2, spawnFn: two([{ route: '/a', candidates: [cand] }, { route: '/b', candidates: [cand, { ...cand, name: 'Other', locator: { role: 'button', name: 'Other' } }] }], 0) });
  assert.deepEqual(res.candidates.map((c) => c.name), ['Options', 'Other']);
  const nested = await runSpec(tmp(), { targets: [T2[0], { route: '/b', state: 'holdings' }], spawnFn: two([{ route: '/a', candidates: [cand] }, { route: '/b', state: 'holdings', candidates: [{ ...cand, name: 'Inner' }] }], 0) });
  assert.deepEqual(nested.candidates.map((c) => c.name), ['Options'], 'non-default states propose nothing');
});

test('formatDelta last line', () => {
  assert.equal(formatDelta({ regressions: [], warnings: [] }, 1, 3).split('\n').pop(), 'If a change is intended, ask the user before adding it to .cartographer/allow.json.');
});

test('exit 0 with missing results says "no results for"', async () => {
  const res = await runSpec(tmp(), { targets: T2, spawnFn: two([{ route: '/a' }], 0) });
  assert.equal(res.reason, 'no results for /b@default');
});

test('CLI relative --targets-file resolves against --root, not cwd', () => {
  const root = cliProject();
  fs.writeFileSync(path.join(root, 't.json'), '[]');
  const r = spawnSync(process.execPath, [RUN, '--root', root, '--targets-file', 't.json'], { encoding: 'utf8', cwd: os.tmpdir() });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /nothing to check \(no targets\)/);
});

test('CLI --missing-only with all contracts present', () => {
  const root = cliProject();
  fs.mkdirSync(path.join(root, 'tests', 'cartographer', 'contracts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tests', 'cartographer', 'contracts', 'x@default.json'), JSON.stringify({ route: '/x', state: 'default' }));
  const r = cli(['--root', root, '--mode', 'update', '--missing-only', '--files', 'src/x.js']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout.trim(), 'Cartographer: nothing to capture (all contracts exist)');
});

test('CLI standalone --clear-run rejects target flags without --mode', () => {
  const r = cli(['--root', cliProject(), '--clear-run', 'main', '--files', 'src/x.js']);
  assert.equal(r.status, 2);
});

test('CLI --from-run + --files union', () => {
  const root = cliProject();
  fs.mkdirSync(path.join(root, '.cartographer'));
  fs.writeFileSync(path.join(root, '.cartographer', 'run-main.json'), JSON.stringify({ files: ['README.md'] }));
  // README alone reaches no route; the --files entry adds src/x.js, which does (contract missing).
  const r = cli(['--root', root, '--from-run', 'main', '--files', 'src/x.js']);
  assert.match(r.stdout, /no contracts yet/);
});

test('CLI --mode check --clear-run keeps the run when the check does not pass', () => {
  const root = cliProject();
  fs.mkdirSync(path.join(root, '.cartographer'));
  fs.writeFileSync(path.join(root, '.cartographer', 'run-main.json'), JSON.stringify({ files: [] }));
  const r = cli(['--root', root, '--mode', 'check', '--targets', '[{"route":"/x","state":"default"}]', '--clear-run', 'main']);
  assert.equal(r.status, 2, r.stdout + r.stderr); // baseUrl unreachable -> not checked
  assert.ok(fs.existsSync(path.join(root, '.cartographer', 'run-main.json')));
});

test('CLI update --from-run all + --files unions both, reaches the runner, clears only on success', () => {
  const root = cliProject();
  fs.mkdirSync(path.join(root, '.cartographer'));
  const runFile = path.join(root, '.cartographer', 'run-main.json');
  fs.writeFileSync(runFile, JSON.stringify({ files: ['README.md'] }));
  // src/x.js comes from --files only; it reaches /x, so the update is attempted (baseUrl unreachable -> exit 2, run kept)
  let r = cli(['--root', root, '--mode', 'update', '--from-run', 'all', '--files', 'src/x.js', '--clear-run', 'all']);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.ok(fs.existsSync(runFile));
  // nothing reaches a route: no-op, and the run is cleared
  r = cli(['--root', root, '--mode', 'update', '--from-run', 'all', '--files', 'docs/a.md', '--clear-run', 'all']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.existsSync(runFile), false);
});
