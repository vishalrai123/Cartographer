import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setup } from '../../scripts/setup.mjs';
import { startServer } from '../fixtures/serve.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUN = path.join(repo, 'scripts', 'run.mjs');
const base = path.join(repo, 'test', '.tmp', 'with space');

test('run.mjs update/check/regress/allow end to end', async (t) => {
  const root = path.join(base, `run-${process.pid}`);
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  fs.mkdirSync(root, { recursive: true });
  fs.cpSync(path.join(repo, 'test', 'fixtures', 'static-app'), root, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  const server = await startServer(root);
  t.after(async () => { await server.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });

  setup(root, { baseUrl: server.url });
  const cfgPath = path.join(root, 'cartographer.config.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfgPath, 'utf8')), pages: ['/'], devCommand: null }));

  // async: the fixture server lives in this process, so a sync spawn would block it
  const run = (mode) => new Promise((resolve) => {
    const c = spawn(process.execPath, [RUN, '--root', root, '--mode', mode], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    c.stdout.on('data', (d) => { stdout += d; });
    c.stderr.on('data', (d) => { stderr += d; });
    c.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  const up = await run('update');
  assert.equal(up.status, 0, up.stdout + up.stderr);
  assert.match(up.stdout, /locked \d+ controls/);
  const ok = await run('check');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);

  const idx = path.join(root, 'index.html');
  fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replace('<button id="refresh">Refresh</button>', '').replace('<button id="refresh-dup" hidden>Refresh</button>', ''));
  const bad = await run('check');
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /REMOVED/);
  assert.match(bad.stdout, /"Refresh"/);

  fs.mkdirSync(path.join(root, '.cartographer'), { recursive: true });
  fs.writeFileSync(path.join(root, '.cartographer', 'allow.json'), JSON.stringify([{ control: 'refresh', change: 'removed' }]));
  const allowed = await run('check');
  assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
});
