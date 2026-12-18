import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { isMain } from './lib/main.mjs';
import { loadConfig } from './lib/config.mjs';
import { readAllow, readRun, clearRun } from './lib/state.mjs';

const NOT_INSTALLED = 'Playwright is not installed in this project; run /cartographer:map';
const empty = (status, reason) => ({ status, regressions: [], allowed: [], warnings: [], newControls: 0, summary: [], candidates: [], reason });

function isAllowed(reg, allow) {
  const names = [reg.control, reg.name].filter(Boolean).map((s) => String(s).toLowerCase());
  return allow.some((a) => {
    if (!names.includes(String(a.control ?? '').toLowerCase())) return false;
    if (a.change === 'removed') return reg.reason === 'REMOVED';
    if (a.change === 'renamed') return reg.reason === 'RENAMED' || reg.reason === 'REMOVED';
    return a.change === 'changed';
  });
}

function killTree(child) {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGKILL');
  } catch { /* already gone */ }
}

function collect(resultsDir, allow) {
  const out = { regressions: [], allowed: [], warnings: [], newControls: 0, summary: [], candidates: [] };
  let names = [];
  try { names = fs.readdirSync(resultsDir).filter((n) => n.endsWith('.json')).sort(); } catch { /* none */ }
  for (const n of names) {
    let r;
    try { r = JSON.parse(fs.readFileSync(path.join(resultsDir, n), 'utf8')); } catch { continue; }
    out.summary.push({ route: r.route, state: r.state, controls: r.controls, effects: r.effects });
    out.candidates.push(...(r.candidates ?? []));
    out.newControls += r.newControls ?? 0;
    out.warnings.push(...(r.warnings ?? []));
    for (const g of r.regressions ?? []) {
      if (!g.gating) out.warnings.push(`${g.route}@${g.state} [${g.vp}] ${g.reason} "${g.name}"${g.detail ? ` — ${g.detail}` : ''}`);
      else (isAllowed(g, allow) ? out.allowed : out.regressions).push(g);
    }
  }
  return out;
}

export async function runSpec(root, { mode = 'check', targets, timeoutMs = 150000, spawnFn = spawn } = {}) {
  const config = loadConfig(root);
  let cli;
  try {
    cli = path.join(path.dirname(createRequire(path.join(root, 'package.json')).resolve('@playwright/test/package.json')), 'cli.js');
  } catch { return empty('NOT_CHECKED', NOT_INSTALLED); }
  if (!fs.existsSync(cli)) return empty('NOT_CHECKED', NOT_INSTALLED);

  if (!config.devCommand) {
    try { await fetch(config.baseUrl, { signal: AbortSignal.timeout(3000) }); } catch { return empty('NOT_CHECKED', `could not reach ${config.baseUrl}`); }
  }

  const resultsDir = path.join(root, '.cartographer', 'results');
  fs.rmSync(resultsDir, { recursive: true, force: true });
  const env = { ...process.env, CARTOGRAPHER_RESULTS_DIR: resultsDir };
  if (mode === 'update') env.CARTOGRAPHER_UPDATE = '1'; else delete env.CARTOGRAPHER_UPDATE;
  if (targets) env.CARTOGRAPHER_TARGETS = JSON.stringify(targets); else delete env.CARTOGRAPHER_TARGETS;

  const child = spawnFn(process.execPath, [cli, 'test', '-c', 'playwright.cartographer.config.mjs'], {
    cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32',
  });
  let err = '';
  child.stdout?.resume();
  child.stderr?.on('data', (d) => { err = (err + d).slice(-4000); });
  let timer;
  const exited = new Promise((resolve) => { child.once('close', (code) => resolve({ code })); child.once('error', (e) => { err += String(e.message); resolve({ code: -1 }); }); });
  const timedOut = new Promise((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs); });
  const first = await Promise.race([exited, timedOut]);
  clearTimeout(timer);
  if (first === 'timeout') {
    killTree(child);
    let t;
    await Promise.race([exited, new Promise((r) => { t = setTimeout(r, 3000); })]); // bounded: a stub may never exit
    clearTimeout(t);
    return empty('NOT_CHECKED', 'timeout');
  }

  const res = collect(resultsDir, readAllow(root));
  if (first.code !== 0 && !res.summary.length) {
    return empty('NOT_CHECKED', `playwright failed: ${err.trim().split('\n').slice(-5).join('\n')}`);
  }
  return { status: res.regressions.length ? 'FAILED' : 'PASSED', ...res };
}

export function formatDelta(result, attempt, max) {
  const lines = [`Cartographer: ${result.regressions.length} regression(s) (attempt ${attempt} of ${max}). Fix them without undoing the requested change:`];
  for (const g of result.regressions) lines.push(`${g.route}@${g.state} [${g.vp}] ${g.reason}${g.role ? ` ${g.role}` : ''} "${g.name}"${g.detail ? ` — ${g.detail}` : ''}`);
  lines.push(...result.warnings.slice(0, 3));
  lines.push('If a change is intended, add it to .cartographer/allow.json.');
  return lines.join('\n');
}

function summarize(res, mode) {
  const lines = res.summary.map((s) => `${mode === 'update' ? 'locked' : 'checked'} ${s.controls} controls (${s.effects} with effects) on ${s.route}@${s.state}`);
  if (res.candidates.length) lines.push(`candidate states: ${res.candidates.map((c) => c.name ?? JSON.stringify(c)).join(', ')}`);
  lines.push(...res.warnings.slice(0, 3));
  return lines.slice(0, 10).join('\n');
}

async function main() {
  const { values: a } = (await import('node:util')).parseArgs({ options: {
    root: { type: 'string' }, mode: { type: 'string', default: 'check' }, targets: { type: 'string' },
    'from-run': { type: 'string' }, 'clear-run': { type: 'string' },
  } });
  const root = path.resolve(a.root ?? process.cwd());
  let targets = a.targets ? JSON.parse(a.targets) : undefined;
  if (a['from-run']) {
    const run = readRun(root, a['from-run']);
    if (!run) { console.log('NOT_CHECKED: no such run'); return 2; }
    const { computeScope } = await import('./scope.mjs');
    const scope = computeScope(root, run.files, loadConfig(root));
    const missing = new Set((scope.missingContracts ?? []).map((t) => `${t.route}\0${t.state}`));
    targets = a.mode === 'update' ? scope.targets : scope.targets.filter((t) => !missing.has(`${t.route}\0${t.state}`));
  }
  const res = await runSpec(root, { mode: a.mode, targets });
  if (res.status === 'NOT_CHECKED') { console.log(`Cartographer: not checked (${res.reason})`); return 2; }
  if (res.status === 'FAILED') { console.log(formatDelta(res, 1, 3)); return 1; }
  console.log(summarize(res, a.mode));
  if (a['clear-run']) clearRun(root, a['clear-run']);
  return 0;
}

if (isMain(import.meta.url)) main().then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 2; });
