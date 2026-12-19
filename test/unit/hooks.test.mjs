import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { track } from '../../hooks/track.mjs';
import { decide } from '../../hooks/gate.mjs';
import { readRun, addFile } from '../../scripts/lib/state.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const hook = (n) => path.join(here, '..', '..', 'hooks', n);
const tmp = (cfg) => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cart-hooks-')));
  if (cfg !== undefined) fs.writeFileSync(path.join(d, 'cartographer.config.json'), typeof cfg === 'string' ? cfg : JSON.stringify(cfg));
  return d;
};
const rm = (d) => fs.rmSync(d, { recursive: true, force: true });
const edit = (file, extra = {}) => ({ tool_input: { file_path: file }, ...extra });
const T = [{ route: '/', state: 'default' }];
const stubDeps = (results, scope = { targets: T, missingContracts: [] }) => {
  let i = 0;
  return {
    computeScope: () => scope,
    runSpec: async () => results[Math.min(i++, results.length - 1)],
    formatDelta: (r, a, m) => `delta attempt ${a} of ${m}`,
  };
};
const gateIn = (cwd, type = 'Stop', extra = {}) => ({ cwd, hook_event_name: type, ...extra });

test('track: no config is fast and writes nothing', () => {
  const d = tmp();
  try {
    const t = Date.now();
    track(edit(path.join(d, 'src', 'home.js')));
    assert.ok(Date.now() - t < 200);
    assert.equal(fs.existsSync(path.join(d, '.cartographer')), false);
    const r = spawnSync(process.execPath, [hook('track.mjs')], { input: JSON.stringify(edit(path.join(d, 'a.js'))), encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  } finally { rm(d); }
});

test('track: records relative path, per-agent file', () => {
  const d = tmp({});
  try {
    // win32: lowercase drive letter + forward slashes, unlike the root's form
    const file = process.platform === 'win32' ? (d[0].toLowerCase() + d.slice(1) + '/src/home.js').replace(/\\/g, '/') : path.join(d, 'src', 'home.js');
    track(edit(file));
    assert.deepEqual(readRun(d, 'main').files, ['src/home.js']);
    track(edit(file, { agent_id: 'sub1' }));
    assert.ok(fs.existsSync(path.join(d, '.cartographer', 'run-sub1.json')));
  } finally { rm(d); }
});

test('track: ignores non-UI files, contract dir; guard-only needs allow.json', () => {
  const d = tmp({});
  const g = tmp({ gate: 'guard-only' });
  try {
    track(edit(path.join(d, 'README.md')));
    track(edit(path.join(d, 'tests', 'cartographer', 'x.js')));
    assert.equal(readRun(d, 'main'), null);
    track(edit(path.join(g, 'a.js')));
    assert.equal(readRun(g, 'main'), null);
    fs.mkdirSync(path.join(g, '.cartographer'));
    fs.writeFileSync(path.join(g, '.cartographer', 'allow.json'), '[]');
    track(edit(path.join(g, 'a.js')));
    assert.deepEqual(readRun(g, 'main').files, ['a.js']);
  } finally { rm(d); rm(g); }
});

test('decide: FAILED x3 blocks with attempts, fourth gives up', async () => {
  const d = tmp({});
  try {
    addFile(d, 'main', 'a.js');
    const deps = stubDeps([{ status: 'FAILED', regressions: [] }]);
    for (const n of [1, 2, 3]) {
      const o = JSON.parse((await decide(gateIn(d), deps)).stdout);
      assert.equal(o.decision, 'block');
      assert.match(o.reason, new RegExp(`attempt ${n} of 3`));
    }
    const o = JSON.parse((await decide(gateIn(d), deps)).stdout);
    assert.equal(o.decision, undefined);
    assert.match(o.systemMessage, /still failing after 3/);
    assert.equal(readRun(d, 'main'), null);
  } finally { rm(d); }
});

test('decide: PASSED clears run', async () => {
  const d = tmp({});
  try {
    addFile(d, 'main', 'a.js');
    const o = JSON.parse((await decide(gateIn(d), stubDeps([{ status: 'PASSED', newControls: [1, 2] }]))).stdout);
    assert.match(o.systemMessage, /no regressions/);
    assert.match(o.systemMessage, /2 new control/);
    assert.equal(readRun(d, 'main'), null);
  } finally { rm(d); }
});

test('decide: NOT_CHECKED notifies once', async () => {
  const d = tmp({});
  try {
    addFile(d, 'main', 'a.js');
    const deps = stubDeps([{ status: 'NOT_CHECKED', reason: 'dev server down' }]);
    assert.match(JSON.parse((await decide(gateIn(d), deps)).stdout).systemMessage, /not checked \(dev server down\)/);
    assert.equal((await decide(gateIn(d), deps)).stdout, null);
  } finally { rm(d); }
});

test('decide: timeout / playwright failure clears the run; unreachable keeps it', async () => {
  for (const reason of ['timeout', 'playwright failed for /: boom']) {
    const d = tmp({});
    try {
      addFile(d, 'main', 'a.js');
      const o = JSON.parse((await decide(gateIn(d), stubDeps([{ status: 'NOT_CHECKED', reason }]))).stdout);
      assert.match(o.systemMessage, /not checked/);
      assert.equal(readRun(d, 'main'), null);
    } finally { rm(d); }
  }
  const d = tmp({});
  try {
    addFile(d, 'main', 'a.js');
    await decide(gateIn(d), stubDeps([{ status: 'NOT_CHECKED', reason: 'could not reach http://x' }]));
    assert.equal(readRun(d, 'main').notified, true);
  } finally { rm(d); }
});

test('decide: Stop ignores subagent runs, SubagentStop checks them', async () => {
  const d = tmp({});
  try {
    addFile(d, 'sub1', 'a.js');
    const deps = stubDeps([{ status: 'PASSED' }]);
    assert.equal((await decide(gateIn(d, 'Stop', { agent_id: 'sub1' }), deps)).stdout, null);
    assert.match((await decide(gateIn(d, 'SubagentStop', { agent_id: 'sub1' }), deps)).stdout, /no regressions/);
  } finally { rm(d); }
});

test('decide: missing contracts', async () => {
  const d = tmp({});
  try {
    addFile(d, 'main', 'a.js');
    const all = { targets: T, missingContracts: T };
    const o = JSON.parse((await decide(gateIn(d), stubDeps([], all))).stdout);
    assert.equal(o.systemMessage, 'Cartographer: no contract yet for /; run /cartographer:map to protect them.');
    assert.equal(readRun(d, 'main'), null);
    addFile(d, 'main', 'a.js');
    const some = { targets: [...T, { route: '/b', state: 'default' }], missingContracts: [{ route: '/b', state: 'default' }] };
    const o2 = JSON.parse((await decide(gateIn(d), stubDeps([{ status: 'PASSED' }], some))).stdout);
    assert.match(o2.systemMessage, /1 route\(s\) checked.*no contract yet for \/b/);
  } finally { rm(d); }
});

test('decide: malformed config never blocks', async () => {
  const d = tmp('{ nope');
  try {
    addFile(d, 'main', 'a.js');
    const o = JSON.parse((await decide(gateIn(d), stubDeps([]))).stdout);
    assert.match(o.systemMessage, /^Cartographer: cartographer\.config\.json/);
    assert.equal(o.decision, undefined);
  } finally { rm(d); }
});

test('decide: malformed config is reported even with no run recorded', async () => {
  const d = tmp('{ nope');
  try {
    const o = JSON.parse((await decide(gateIn(d), stubDeps([]))).stdout);
    assert.match(o.systemMessage, /^Cartographer: cartographer\.config\.json/);
  } finally { rm(d); }
});

test('track: shell edits are picked up from git status (recent UI files only)', () => {
  const d = tmp({});
  try {
    const git = (...a) => spawnSync('git', ['-C', d, ...a], { encoding: 'utf8' });
    if (git('init', '-q').status !== 0) return; // no git on this machine
    git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
    fs.mkdirSync(path.join(d, 'src'));
    for (const f of ['src/old.js', 'src/new.js', 'notes.txt']) fs.writeFileSync(path.join(d, f), 'a');
    git('add', '-A'); git('commit', '-qm', 'init');
    for (const f of ['src/old.js', 'src/new.js', 'notes.txt']) fs.appendFileSync(path.join(d, f), 'b');
    const old = new Date(Date.now() - 600000);
    fs.utimesSync(path.join(d, 'src/old.js'), old, old);
    for (const tool_name of ['Bash', 'PowerShell']) {
      track({ tool_name, cwd: d, duration_ms: 60000 }); // wide window: git calls are slow under full-suite load; old.js is 10 min old
      assert.deepEqual(readRun(d, 'main').files, ['src/new.js']);
      fs.rmSync(path.join(d, '.cartographer', 'run-main.json'));
    }
    const nogit = tmp({});
    try { track({ tool_name: 'Bash', cwd: nogit }); assert.equal(readRun(nogit, 'main'), null); } finally { rm(nogit); }
  } finally { rm(d); }
});

test('track: shell edits work when the config lives in a git subfolder; missing duration_ms uses a 60 s window', () => {
  const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cart-hooks-')));
  try {
    const git = (...a) => spawnSync('git', ['-C', top, ...a], { encoding: 'utf8' });
    if (git('init', '-q').status !== 0) return;
    const d = path.join(top, 'apps', 'web');
    fs.mkdirSync(path.join(d, 'src'), { recursive: true });
    fs.writeFileSync(path.join(d, 'cartographer.config.json'), '{}');
    fs.writeFileSync(path.join(top, 'other.tsx'), 'a');
    fs.writeFileSync(path.join(d, 'src', 'x.tsx'), 'a');
    const t = new Date(Date.now() - 30000);
    fs.utimesSync(path.join(d, 'src', 'x.tsx'), t, t);
    track({ tool_name: 'Bash', cwd: d });
    assert.deepEqual(readRun(d, 'main').files, ['src/x.tsx']);
  } finally { rm(top); }
});

test('hooks.json tracks shell tools asynchronously', () => {
  const h = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'hooks', 'hooks.json'), 'utf8')).hooks.PostToolUse;
  const e = h.find((x) => x.matcher === 'Bash|PowerShell');
  assert.equal(e.hooks[0].async, true);
  assert.equal(e.hooks[0].timeout, 10);
  assert.match(e.hooks[0].command, /track\.mjs/);
});

test('gate.mjs spawned without config exits 0 silently', () => {
  const d = tmp();
  try {
    const r = spawnSync(process.execPath, [hook('gate.mjs')], { input: JSON.stringify(gateIn(d)), encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    const bad = spawnSync(process.execPath, [hook('gate.mjs')], { input: 'not json', encoding: 'utf8' });
    assert.equal(bad.status, 0);
    assert.equal(bad.stdout, '');
  } finally { rm(d); }
});

const lockTest = (name, setup, check) => test(name, async () => {
  const d = tmp({ timeouts: { gate: 169900 } }); // wait = 100 ms, stale = 189.9 s
  try {
    addFile(d, 'main', 'a.js');
    const lock = path.join(d, '.cartographer', 'gate.lock');
    fs.writeFileSync(lock, '');
    setup(lock);
    check(JSON.parse((await decide(gateIn(d), stubDeps([{ status: 'PASSED' }]))).stdout));
  } finally { rm(d); }
});
lockTest('decide: fresh lock -> another check is running', () => {}, (o) => assert.match(o.systemMessage, /not checked \(another check is running\)/));
lockTest('decide: stale lock is taken over', (lock) => { const old = new Date(Date.now() - 300000); fs.utimesSync(lock, old, old); }, (o) => assert.match(o.systemMessage, /no regressions/));
