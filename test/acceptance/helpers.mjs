import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startServer } from '../fixtures/serve.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(repo, 'test', '.tmp', 'with space');
const CLI = path.join(repo, 'node_modules', '@playwright', 'test', 'cli.js');

export const CONFIG = {
  baseUrl: 'http://127.0.0.1:0',
  pages: ['/', '/pricing'],
  states: { '/': [{ name: 'holdings', steps: [{ click: { role: 'tab', name: 'Holdings' } }] }] },
};

export function writeConfig(root, patch = {}) {
  fs.writeFileSync(path.join(root, 'cartographer.config.json'), JSON.stringify({ ...CONFIG, ...patch }, null, 2));
}

export function makeProject(name) {
  const root = path.join(TMP, name);
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  fs.mkdirSync(root, { recursive: true });
  fs.cpSync(path.join(repo, 'test', 'fixtures', 'static-app'), root, { recursive: true });
  const td = path.join(root, 'tests', 'cartographer');
  fs.cpSync(path.join(repo, 'templates', 'engine'), path.join(td, 'engine'), { recursive: true });
  fs.copyFileSync(path.join(repo, 'templates', 'cartographer.contracts.mjs'), path.join(td, 'cartographer.contracts.mjs'));
  fs.copyFileSync(path.join(repo, 'templates', 'playwright.cartographer.config.mjs'), path.join(root, 'playwright.cartographer.config.mjs'));
  writeConfig(root);
  return root;
}

export function runPlaywright(root, env = {}) {
  const resultsDir = path.join(root, '.cartographer', 'results');
  fs.rmSync(resultsDir, { recursive: true, force: true });
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, 'test', '-c', 'playwright.cartographer.config.mjs'], {
      cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      const results = {};
      if (fs.existsSync(resultsDir)) for (const f of fs.readdirSync(resultsDir)) results[f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(resultsDir, f), 'utf8'));
      resolve({ code, results, output: out });
    });
  });
}

export function mutate(root, rel, from, to) {
  const file = path.join(root, rel);
  const src = fs.readFileSync(file, 'utf8');
  if (!src.includes(from)) throw new Error(`mutate: "${from}" not found in ${rel}`);
  fs.writeFileSync(file, src.split(from).join(to));
}

export const contractOf = (root, s) => JSON.parse(fs.readFileSync(path.join(root, 'tests', 'cartographer', 'contracts', `${s}.json`), 'utf8'));

/** Fresh project + server; cleans both up afterwards. */
export async function withProject(name, fn) {
  const root = makeProject(name);
  let server = await startServer(root);
  writeConfig(root, { baseUrl: server.url });
  const ctx = {
    root,
    get server() { return server; },
    update: (env) => runPlaywright(root, { CARTOGRAPHER_UPDATE: '1', ...env }),
    check: (env) => runPlaywright(root, env),
    restart: async (opts) => { const port = server.port; await server.close(); server = await startServer(root, { port, ...opts }); },
  };
  try { return await fn(ctx); }
  finally {
    await server.close();
    // Windows may hold the dir briefly after Chromium exits; a failed cleanup must not fail the test.
    try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch { /* leftover is under gitignored test/.tmp */ }
  }
}
