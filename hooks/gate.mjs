import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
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
    const run = readRun(root, key);
    if (!run || !run.files.length) return { stdout: null };

    const config = loadConfig(root);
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

    const res = await withLock(root, () => d.runSpec(root, { mode: 'check', targets: checked, timeoutMs: config.timeouts.gate }));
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

function isMain() {
  try {
    const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
    return norm(fs.realpathSync(process.argv[1])) === norm(fs.realpathSync(fileURLToPath(import.meta.url)));
  } catch { return false; }
}

async function main() {
  try {
    const { stdout } = await decide(JSON.parse(fs.readFileSync(0, 'utf8')));
    if (stdout) process.stdout.write(stdout + '\n');
  } catch { /* invalid input: stay silent */ }
  process.exit(0);
}

if (isMain()) main();
