import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installAntigravity } from '../../bin/cartographer.mjs';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'cartographer.mjs');
const cli = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8', timeout: 30000 });

test('cli: usage, unknown command, script passthrough exit codes', () => {
  assert.equal(cli().status, 0);
  assert.match(cli().stdout, /install antigravity/);
  assert.equal(cli('nope').status, 2);
  assert.equal(cli('run', '--mode', 'nope').status, 2); // run.mjs's own exit code comes through
});

test('cli: install antigravity copies a loadable plugin and refuses a git clone', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cart-home-'));
  try {
    const { dest } = installAntigravity(home);
    assert.equal(dest, path.join(home, '.gemini', 'config', 'plugins', 'cartographer'));
    for (const f of ['.antigravity-plugin/plugin.json', 'hooks.json', 'hooks/agy.mjs', 'scripts/run.mjs', 'skills/map/SKILL.md', 'templates/engine/browser.mjs']) {
      assert.ok(fs.existsSync(path.join(dest, f)), f);
    }
    assert.equal(fs.existsSync(path.join(dest, 'test')), false);
    const r = spawnSync(process.execPath, ['./hooks/agy.mjs', 'track'], { cwd: dest, input: '{}', encoding: 'utf8' });
    assert.equal(r.stdout, '{}');
    assert.ok(installAntigravity(home).dest); // re-install replaces the copy
    fs.mkdirSync(path.join(dest, '.git'));
    assert.match(installAntigravity(home).error, /git clone/);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
