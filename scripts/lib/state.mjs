import fs from 'node:fs';
import path from 'node:path';

const dir = (root) => path.join(root, '.cartographer');
const ensure = (root) => { fs.mkdirSync(dir(root), { recursive: true }); return dir(root); };
const runFile = (root, key) => path.join(dir(root), `run-${key.replace(/[^A-Za-z0-9_-]/g, '-')}.json`);

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(root, file, v) { ensure(root); fs.writeFileSync(file, JSON.stringify(v, null, 2)); }

export const readRun = (root, key) => readJson(runFile(root, key), null);
export const writeRun = (root, key, run) => writeJson(root, runFile(root, key), run);
export const clearRun = (root, key) => fs.rmSync(runFile(root, key), { force: true });

export function addFile(root, key, rel) {
  const run = readRun(root, key) ?? { agent: key, files: [], attempts: 0, notified: false, startedAt: new Date().toISOString() };
  if (!run.files.includes(rel)) run.files.push(rel);
  writeRun(root, key, run);
  return run;
}

const allowFile = (root) => path.join(dir(root), 'allow.json');
export const readAllow = (root) => readJson(allowFile(root), []);
export const writeAllow = (root, allow) => writeJson(root, allowFile(root), allow);
export const clearAllow = (root) => fs.rmSync(allowFile(root), { force: true });

export function writeLastDelta(root, text) {
  ensure(root);
  fs.writeFileSync(path.join(dir(root), 'last-delta.json'), text);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function withLock(root, fn, { waitMs = 120000, staleMs = 300000 } = {}) {
  const lock = path.join(ensure(root), 'gate.lock');
  const deadline = Date.now() + waitMs;
  for (;;) {
    try { fs.closeSync(fs.openSync(lock, 'wx')); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    try { if (Date.now() - fs.statSync(lock).mtimeMs > staleMs) { fs.rmSync(lock, { force: true }); continue; } } catch { continue; }
    if (Date.now() >= deadline) return { locked: true };
    await sleep(25);
  }
  try { return await fn(); } finally { fs.rmSync(lock, { force: true }); }
}
