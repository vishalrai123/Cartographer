import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readRun, writeRun, clearRun, addFile, readAllow, writeAllow, clearAllow, withLock, writeLastDelta } from '../../scripts/lib/state.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cart-st-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('run state: addFile dedupes, write/read/clear', () => {
  const d = tmp();
  try {
    assert.equal(readRun(d, 'k'), null);
    addFile(d, 'k', 'src/a.tsx');
    const r = addFile(d, 'k', 'src/a.tsx');
    assert.deepEqual(r.files, ['src/a.tsx']);
    assert.equal(r.attempts, 0);
    assert.equal(r.notified, false);
    assert.equal(readRun(d, 'k').agent, 'k');
    writeRun(d, 'k', { ...r, attempts: 2 });
    assert.equal(readRun(d, 'k').attempts, 2);
    clearRun(d, 'k');
    assert.equal(readRun(d, 'k'), null);
    clearRun(d, 'k');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('agentKey cannot escape .cartographer', () => {
  const d = tmp();
  try {
    addFile(d, 'a/../b', 'x.tsx');
    const files = fs.readdirSync(path.join(d, '.cartographer'));
    assert.deepEqual(files, ['run-a----b.json']);
    assert.equal(fs.readdirSync(d).length, 1);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('allow round-trip', () => {
  const d = tmp();
  try {
    assert.deepEqual(readAllow(d), []);
    const a = [{ control: 'Sort', change: 'removed', route: '/' }];
    writeAllow(d, a);
    assert.deepEqual(readAllow(d), a);
    clearAllow(d);
    assert.deepEqual(readAllow(d), []);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('writeLastDelta writes the string verbatim', () => {
  const d = tmp();
  try {
    writeLastDelta(d, '{"a":1}');
    assert.equal(fs.readFileSync(path.join(d, '.cartographer', 'last-delta.json'), 'utf8'), '{"a":1}');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('withLock serializes concurrent callers', async () => {
  const d = tmp();
  try {
    const spans = [];
    const job = () => withLock(d, async () => {
      const s = Date.now(); await sleep(80); spans.push([s, Date.now()]);
      return 'ok';
    }, { waitMs: 5000 });
    const res = await Promise.all([job(), job()]);
    assert.deepEqual(res, ['ok', 'ok']);
    spans.sort((a, b) => a[0] - b[0]);
    assert.ok(spans[1][0] >= spans[0][1]);
    assert.equal(fs.existsSync(path.join(d, '.cartographer', 'gate.lock')), false);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('withLock removes stale lock, returns locked when busy, releases on throw', async () => {
  const d = tmp();
  try {
    fs.mkdirSync(path.join(d, '.cartographer'), { recursive: true });
    const lock = path.join(d, '.cartographer', 'gate.lock');
    fs.writeFileSync(lock, '');
    const old = new Date(Date.now() - 10000);
    fs.utimesSync(lock, old, old);
    assert.equal(await withLock(d, async () => 'fresh', { staleMs: 1000 }), 'fresh');

    let release;
    const held = withLock(d, () => new Promise((r) => { release = r; }), { waitMs: 1000 });
    await sleep(30);
    assert.deepEqual(await withLock(d, async () => 'no', { waitMs: 50 }), { locked: true });
    release('done');
    assert.equal(await held, 'done');

    await assert.rejects(withLock(d, async () => { throw new Error('boom'); }), /boom/);
    assert.equal(fs.existsSync(lock), false);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('readRun ignores wrong-shaped state; addFile recovers', () => {
  const d = tmp();
  try {
    fs.mkdirSync(path.join(d, '.cartographer'));
    fs.writeFileSync(path.join(d, '.cartographer', 'run-k.json'), '[]');
    assert.equal(readRun(d, 'k'), null);
    assert.deepEqual(addFile(d, 'k', 'a.tsx').files, ['a.tsx']);
    assert.deepEqual(fs.readdirSync(path.join(d, '.cartographer')), ['run-k.json']);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('readAllow ignores wrong-shaped allow.json so regressions still gate', () => {
  const d = tmp();
  try {
    fs.mkdirSync(path.join(d, '.cartographer'));
    const f = path.join(d, '.cartographer', 'allow.json');
    for (const bad of ['{"allow":[{"control":"x","change":"removed"}]}', '[null]', '["x", 3]', 'nope']) {
      fs.writeFileSync(f, bad);
      assert.deepEqual(readAllow(d), [], bad);
    }
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
