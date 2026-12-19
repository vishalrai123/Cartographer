// Antigravity (native hooks.json) adapter: maps Antigravity hook stdin/stdout onto track() and decide().
// Usage (cwd is the plugin root): node ./hooks/agy.mjs track|stop
import fs from 'node:fs';
import path from 'node:path';
import { isMain } from '../scripts/lib/main.mjs';
import { track } from './track.mjs';
import { decide } from './gate.mjs';

const cwdOf = (i) => (typeof i?.cwd === 'string' && i.cwd) || i?.workspacePaths?.[0];

/** PostToolUse { toolCall: { name, args } } → track() input, or null for tools that edit nothing. */
export function toTrackInput(i) {
  const name = i?.toolCall?.name;
  const a = i?.toolCall?.args ?? {};
  const cwd = cwdOf(i);
  if (name === 'run_command') return cwd ? { tool_name: 'Bash', cwd } : null; // no duration given: track's 60 s window applies
  if (typeof a.Path !== 'string' || !a.Path || /^read_|^view_|^list_/.test(name ?? '')) return null;
  return { tool_name: 'Edit', tool_input: { file_path: path.resolve(cwd ?? '.', a.Path) } };
}

/**
 * Stop → decide(). Antigravity has no SubagentStop and every edit is tracked under 'main'.
 * A block becomes {"decision":"continue"}; notices have no Stop channel in Antigravity, so they go to stderr.
 */
export async function stop(i, deps) {
  const cwd = cwdOf(i);
  if (!cwd) return {};
  const { stdout } = await decide({ hook_event_name: 'Stop', cwd }, deps);
  const o = stdout ? JSON.parse(stdout) : {};
  if (o.decision === 'block') return { decision: 'continue', reason: o.reason };
  if (o.systemMessage) process.stderr.write(`${o.systemMessage}\n`);
  return {};
}

if (isMain(import.meta.url)) {
  let out = {};
  try {
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (process.argv[2] === 'stop') out = await stop(input);
    else { const t = toTrackInput(input); if (t) track(t); }
  } catch { /* hooks never fail */ }
  process.stdout.write(JSON.stringify(out));
  process.exitCode = 0;
}
