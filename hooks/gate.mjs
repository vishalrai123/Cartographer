import fs from 'node:fs';
import { isMain } from '../scripts/lib/main.mjs';
import { findProjectRoot, loadConfig } from '../scripts/lib/config.mjs';
import { readRun, writeRun, clearRun, withLock, writeLastDelta } from '../scripts/lib/state.mjs';

const MAX = 3;
const msg = (s) => ({ stdout: JSON.stringify({ systemMessage: s }) });

async function defaults(deps) {
  const d = { ...deps };
  if (!d.computeScope) d.computeScope = (await import('../scripts/scope.mjs')).computeScope;
  if (!d.runSpec || !d.formatDelta) {
    const run = await import('../scripts/run.mjs'); // lazy: only needed once there is something to check
    d.runSpec ??= run.runSpec;
    d.formatDelta ??= run.formatDelta;
  }
  return d;
}

export async function decide(input, deps = {}) {
  try {
    const root = input?.cwd ? findProjectRoot(input.cwd) : null;
    if (!root) return { stdout: null };
    if (input.hook_event_name === 'Stop' && input.agent_id) return { stdout: null };
    const key = input.agent_id ?? 'main';
    const config = loadConfig(root); // before readRun: a malformed config is reported on every Stop
    const run = readRun(root, key);
    if (!run || !run.files.length) return { stdout: null };

    const t0 = Date.now();
    const gateMs = Math.min(config.timeouts.gate, 150000);
    const d = await defaults(deps);
    const scope = d.computeScope(root, run.files, config);
    if (!scope.targets.length) { clearRun(root, key); return { stdout: null }; }

    const k = (t) => `${t.route}\0${t.state}`;
    const missingKeys = new Set((scope.missingContracts ?? []).map(k));
    const missing = [...new Set((scope.missingContracts ?? []).map((t) => t.route))];
    const noteFor = (s) => (missing.length ? `${s} Cartographer: no contract yet for ${missing.join(', ')}; run /cartographer:map to protect them.` : s);
    const checked = scope.targets.filter((t) => !missingKeys.has(k(t)));
    if (!checked.length) {
      clearRun(root, key);
      return msg(`Cartographer: no contract yet for ${missing.join(', ')}; run /cartographer:map to protect them.`);
    }

    // whole hook stays under its 180s timeout: the run gets what is left of 170s after lock wait and scope
    const res = await withLock(root, () => d.runSpec(root, { mode: 'check', targets: checked, timeoutMs: Math.max(1000, Math.min(gateMs, 170000 - (Date.now() - t0))) }), { waitMs: Math.max(0, 170000 - gateMs - (Date.now() - t0)), staleMs: gateMs + 20000 });
    const result = res?.locked ? { status: 'NOT_CHECKED', reason: 'another check is running' } : res;
    const withNote = (m) => (m.systemMessage ? { systemMessage: noteFor(m.systemMessage) } : m);

    if (result.status === 'PASSED') {
      clearRun(root, key);
      const nc = result.newControls?.length ?? result.newControls ?? 0;
      const n = new Set(checked.map((t) => t.route)).size;
      return { stdout: JSON.stringify(withNote({ systemMessage: `Cartographer: ${n} route(s) checked, no regressions.` + (nc ? ` ${nc} new control(s) not locked yet; /cartographer:map locks them.` : '') })) };
    }
    if (result.status === 'FAILED') {
      run.attempts += 1;
      writeLastDelta(root, JSON.stringify(result, null, 2));
      if (run.attempts <= MAX) {
        writeRun(root, key, run);
        const reason = noteFor(d.formatDelta(result, run.attempts, MAX));
        return { stdout: JSON.stringify({ decision: 'block', reason }) };
      }
      clearRun(root, key);
      return { stdout: JSON.stringify(withNote({ systemMessage: `Cartographer: still failing after ${MAX} fix attempts. Details: .cartographer/last-delta.json` })) };
    }
    if (result.reason === 'timeout' || String(result.reason).startsWith('playwright failed')) {
      clearRun(root, key); // else every later turn pays the full timeout again
      return { stdout: JSON.stringify(withNote({ systemMessage: `Cartographer: regressions not checked (${result.reason}).` })) };
    }
    if (!run.notified) {
      run.notified = true;
      writeRun(root, key, run);
      return { stdout: JSON.stringify(withNote({ systemMessage: `Cartographer: regressions not checked (${result.reason ?? 'unknown'}).` })) };
    }
    return { stdout: null };
  } catch (e) {
    return msg(`Cartographer: ${e?.message ?? e}`);
  }
}

async function main() {
  try {
    const { stdout } = await decide(JSON.parse(fs.readFileSync(0, 'utf8')));
    if (stdout) process.stdout.write(stdout + '\n');
  } catch { /* invalid input: stay silent */ }
  process.exitCode = 0;
}

if (isMain(import.meta.url)) main();
