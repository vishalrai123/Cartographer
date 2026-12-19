import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { isMain } from './lib/main.mjs';
import { loadConfig, toRel } from './lib/config.mjs';
import { readAllow, readRun, clearRun, withLock } from './lib/state.mjs';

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
  const out = { regressions: [], allowed: [], warnings: [], newControls: 0, summary: [], candidates: [], bad: 0, rawGating: 0 };
  let names = [];
  const seen = new Set();
  try { names = fs.readdirSync(resultsDir).filter((n) => n.endsWith('.json')).sort(); } catch { /* none */ }
  for (const n of names) {
    let r;
    try { r = JSON.parse(fs.readFileSync(path.join(resultsDir, n), 'utf8')); } catch { out.bad++; continue; }
    out.summary.push({ route: r.route, state: r.state, controls: r.controls, effects: r.effects });
    // only the default state: map writes candidates as one-click steps from the default view
    for (const c of r.state === 'default' ? r.candidates ?? [] : []) {
      const k = JSON.stringify({ kind: c.kind, name: c.name, locator: c.locator });
      if (!seen.has(k)) { seen.add(k); out.candidates.push(c); }
    }
    out.newControls += r.newControls ?? 0;
    out.warnings.push(...(r.warnings ?? []));
    for (const g of r.regressions ?? []) {
      if (g.gating === false) out.warnings.push(`${g.route}@${g.state} [${g.vp}] ${g.reason} "${g.name}"${g.detail ? ` — ${g.detail}` : ''}`);
      else (out.rawGating++, isAllowed(g, allow) ? out.allowed : out.regressions).push(g);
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
  const tail = err.trim().split('\n').slice(-5).join('\n');
  const done = new Set(res.summary.map((x) => `${x.route}\0${x.state}`));
  const unchecked = targets ? targets.filter((t) => !done.has(`${t.route}\0${t.state ?? 'default'}`)).map((t) => `${t.route}@${t.state ?? 'default'}`) : [];
  if (res.bad) unchecked.push('<unreadable results file>');
  const { bad, rawGating, ...out } = res;
  if (unchecked.length) {
    if (out.regressions.length) return { status: 'FAILED', ...out, warnings: [...out.warnings, ...unchecked.map((u) => `not checked: ${u}`)] };
    return empty('NOT_CHECKED', first.code === 0 ? `no results for ${unchecked.join(', ')}` : `playwright failed for ${unchecked.join(', ')}: ${tail}`);
  }
  if (!targets && first.code !== 0 && !rawGating) return empty('NOT_CHECKED', `playwright failed: ${tail}`);
  return { status: out.regressions.length ? 'FAILED' : 'PASSED', ...out };
}

export function formatDelta(result, attempt, max) {
  const lines = [`Cartographer: ${result.regressions.length} regression(s) (attempt ${attempt} of ${max}). Fix them without undoing the requested change:`];
  for (const g of result.regressions) lines.push(`${g.route}@${g.state} [${g.vp}] ${g.reason}${g.role ? ` ${g.role}` : ''} "${g.name}"${g.detail ? ` — ${g.detail}` : ''}`);
  lines.push(...result.warnings.slice(0, 3));
  lines.push('If a change is intended, ask the user before adding it to .cartographer/allow.json.');
  return lines.join('\n');
}

export function summarize(res, mode, scopeLines = []) {
  const lines = res.summary.map((x) => `${mode === 'update' ? 'locked' : 'checked'} ${x.controls} controls (${x.effects} with effects) on ${x.route}@${x.state}`).slice(0, 10);
  for (const c of res.candidates.slice(0, 10)) lines.push(`candidate ${c.kind} "${c.name}" ${JSON.stringify(c.locator)}`);
  lines.push(...res.warnings.slice(0, 5), ...scopeLines);
  return lines.join('\n');
}

function parseArgs(argv) {
  const a = { files: [] };
  const val = new Set(['--root', '--mode', '--targets', '--targets-file', '--from-run', '--clear-run']);
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--missing-only') a.missingOnly = true;
    else if (k === '--files') { while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) a.files.push(argv[++i]); }
    else if (val.has(k) && i + 1 < argv.length) a[k.slice(2)] = argv[++i];
    else throw new Error(`unknown or incomplete flag ${k}`);
  }
  return a;
}

const runKeys = (root) => { try { return fs.readdirSync(path.join(root, '.cartographer')).map((n) => /^run-(.+)\.json$/.exec(n)?.[1]).filter(Boolean); } catch { return []; } };
const clearRuns = (root, key) => { for (const k of key === 'all' ? runKeys(root) : [key]) clearRun(root, k); };
const nothing = (reason) => { console.log(`Cartographer: nothing to check (${reason})`); return 0; };

async function main() {
  const usage = 'usage: run.mjs [--root dir] [--mode check|update] [--targets json | --targets-file f | --files p... | --from-run key|all] [--missing-only] [--clear-run key|all]';
  let a;
  try { a = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`${e.message}\n${usage}`); return 2; }
  const root = path.resolve(a.root ?? process.cwd());
  const targeted = a.targets || a['targets-file'] || a['from-run'] || a.files.length;
  if (a['clear-run'] && !a.mode && !targeted) { clearRuns(root, a['clear-run']); console.log(`Cartographer: cleared run ${a['clear-run']}`); return 0; }
  if (!a.mode && a['clear-run']) { console.error(usage); return 2; }
  const mode = a.mode ?? 'check';
  if (mode !== 'check' && mode !== 'update') { console.error(usage); return 2; }

  let targets;
  let scopeLines = [];
  try {
    if (a.targets) targets = JSON.parse(a.targets);
    else if (a['targets-file']) targets = JSON.parse(fs.readFileSync(path.resolve(root, a['targets-file']), 'utf8'));
  } catch (e) { console.error(`bad targets: ${e.message}`); return 2; }
  if (a['from-run'] || a.files.length) {
    const files = new Set(a.files.map((p) => toRel(root, path.resolve(root, p))).filter(Boolean));
    const key = a['from-run'];
    if (key) for (const k of key === 'all' ? runKeys(root) : [key]) for (const f of readRun(root, k)?.files ?? []) files.add(f);
    if (!files.size) { return nothing('no edits recorded'); }
    const { computeScope } = await import('./scope.mjs');
    const config = loadConfig(root);
    const scope = computeScope(root, [...files], config);
    const missing = new Set((scope.missingContracts ?? []).map((t) => `${t.route}\0${t.state}`));
    targets = mode === 'update' ? (a.missingOnly ? scope.missingContracts ?? [] : scope.targets) : scope.targets.filter((t) => !missing.has(`${t.route}\0${t.state}`));
    scopeLines = [...(scope.warnings ?? []), ...(scope.unmappedUi ?? []).map((u) => `unmapped UI file: ${u}`)];
    if (!targets.length) {
      for (const l of scopeLines) console.log(l);
      if (key) clearRuns(root, key);
      if (a.missingOnly && mode === 'update' && scope.targets.length) { console.log('Cartographer: nothing to capture (all contracts exist)'); return 0; }
      if (scope.targets.length) {
        console.log(`Cartographer: not checked (no contracts yet for ${[...new Set(scope.targets.map((t) => t.route))].join(', ')}; run /cartographer:map)`);
        return 2;
      }
      return nothing('no route reached by the edited files');
    }
  }
  if (targets && !targets.length) return nothing('no targets');
  const config = loadConfig(root);
  const locked = await withLock(root, () => runSpec(root, { mode, targets, timeoutMs: config.timeouts.gate }), { waitMs: config.timeouts.gate, staleMs: config.timeouts.gate + 20000 });
  const res = locked?.locked ? { status: 'NOT_CHECKED', reason: 'another check is running' } : locked;
  if (res.status === 'NOT_CHECKED') { console.log(`Cartographer: not checked (${res.reason})`); return 2; }
  if (res.status === 'FAILED') { console.log(formatDelta(res, 1, 3)); return 1; }
  console.log(summarize(res, mode, scopeLines));
  if (a['clear-run']) clearRuns(root, a['clear-run']);
  return 0;
}

if (isMain(import.meta.url)) main().then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 2; });
