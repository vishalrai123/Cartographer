import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { toTrackInput, stop } from '../../hooks/agy.mjs';
import { addFile, readRun } from '../../scripts/lib/state.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cart-agy-')));
  fs.writeFileSync(path.join(d, 'cartographer.config.json'), '{}');
  return d;
};
const rm = (d) => fs.rmSync(d, { recursive: true, force: true });
const deps = (result) => ({
  computeScope: () => ({ targets: [{ route: '/', state: 'default' }], missingContracts: [] }),
  runSpec: async () => result,
  formatDelta: () => 'Cartographer: 1 regression(s) (attempt 1 of 3).',
});

test('agy toTrackInput maps Antigravity tool calls', () => {
  const cwd = path.resolve('/w');
  assert.deepEqual(toTrackInput({ cwd, toolCall: { name: 'write_file', args: { Path: path.join(cwd, 'a.tsx') } } }),
    { tool_name: 'Edit', tool_input: { file_path: path.join(cwd, 'a.tsx') } });
  assert.deepEqual(toTrackInput({ cwd, toolCall: { name: 'edit_file', args: { Path: 'src/b.css' } } }),
    { tool_name: 'Edit', tool_input: { file_path: path.join(cwd, 'src', 'b.css') } });
  assert.deepEqual(toTrackInput({ cwd, toolCall: { name: 'run_command', args: { CommandLine: 'sed -i x a.tsx' } } }),
    { tool_name: 'Bash', cwd });
  assert.equal(toTrackInput({ cwd, toolCall: { name: 'read_file', args: { Path: 'a.tsx' } } }), null);
  assert.equal(toTrackInput({ cwd, toolCall: { name: 'browser_click', args: {} } }), null);
  assert.equal(toTrackInput({}), null);
});

test('agy stop: regressions keep the agent working; pass and no-config allow the stop', async () => {
  const d = tmp();
  try {
    addFile(d, 'main', 'index.html');
    const o = await stop({ hookEventName: 'Stop', cwd: d, continuationActive: false }, deps({ status: 'FAILED', regressions: [{}] }));
    assert.equal(o.decision, 'continue');
    assert.match(o.reason, /regression/);
    assert.deepEqual(await stop({ cwd: d }, deps({ status: 'PASSED' })), {});
    assert.equal(readRun(d, 'main'), null);
    assert.deepEqual(await stop({ cwd: os.tmpdir() }, deps({ status: 'FAILED' })), {});
    assert.deepEqual(await stop({}, deps({ status: 'FAILED' })), {});
  } finally { rm(d); }
});

test('agy track via the hook command records an edit, output is valid JSON', () => {
  const d = tmp();
  try {
    const input = JSON.stringify({ hookEventName: 'PostToolUse', cwd: d, toolCall: { name: 'edit_file', args: { Path: path.join(d, 'src', 'x.tsx') } } });
    const r = spawnSync(process.execPath, ['./hooks/agy.mjs', 'track'], { cwd: repo, input, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.deepEqual(JSON.parse(r.stdout), {});
    assert.deepEqual(readRun(d, 'main').files, ['src/x.tsx']);
    const bad = spawnSync(process.execPath, ['./hooks/agy.mjs', 'stop'], { cwd: repo, input: 'not json', encoding: 'utf8' });
    assert.equal(bad.status, 0);
    assert.deepEqual(JSON.parse(bad.stdout), {});
  } finally { rm(d); }
});

test('Antigravity manifest and native hooks.json', () => {
  const m = JSON.parse(fs.readFileSync(path.join(repo, '.antigravity-plugin', 'plugin.json'), 'utf8'));
  const claude = JSON.parse(fs.readFileSync(path.join(repo, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(m.name, 'cartographer');
  assert.equal(m.version, claude.version);
  assert.ok(fs.existsSync(path.join(repo, m.logo)));
  const h = JSON.parse(fs.readFileSync(path.join(repo, 'hooks.json'), 'utf8')).cartographer;
  assert.match(h.PostToolUse[0].matcher, /edit_file/);
  assert.equal(h.PostToolUse[0].hooks[0].command, 'node ./hooks/agy.mjs track');
  assert.equal(h.Stop[0].command, 'node ./hooks/agy.mjs stop');
  assert.ok(h.Stop[0].timeout >= 180);
});
