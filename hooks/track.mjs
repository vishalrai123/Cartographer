import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isMain } from '../scripts/lib/main.mjs';
import { findProjectRoot, loadConfig, toRel, isUiFile } from '../scripts/lib/config.mjs';
import { addFile } from '../scripts/lib/state.mjs';

function trackShell(input) {
  if (typeof input.cwd !== 'string') return;
  const root = findProjectRoot(input.cwd);
  if (!root) return;
  const git = (...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8', timeout: 5000 });
  // Porcelain paths are relative to the git top-level; strip root's prefix instead of comparing
  // absolute paths, which differ when one side is an 8.3 short name (C:\Users\RUNNER~1).
  const pre = git('rev-parse', '--show-prefix');
  const g = git('status', '--porcelain', '-z', '--untracked-files=all', '--', '.');
  if (pre.error || pre.status !== 0 || g.error || g.status !== 0) return;
  const prefix = pre.stdout.trim();
  const config = loadConfig(root);
  const since = Date.now() - (Number.isFinite(input.duration_ms) ? input.duration_ms : 60000) - 2000;
  // shortcut: renames ("R  new\0old") list the old path as its own entry; it fails the mtime stat and is skipped
  for (const entry of g.stdout.split('\0')) {
    if (entry.length < 4) continue;
    const p = entry.slice(3); // "XY path"
    if (!p.startsWith(prefix)) continue;
    const rel = p.slice(prefix.length);
    const abs = path.join(root, rel);
    if (!rel || !isUiFile(config, rel)) continue;
    try { if (fs.statSync(abs).mtimeMs < since) continue; } catch { continue; }
    if (config.gate === 'guard-only' && !fs.existsSync(path.join(root, '.cartographer', 'allow.json'))) continue;
    addFile(root, input.agent_id ?? 'main', rel);
  }
}

export function track(input) {
  if (input?.tool_name === 'Bash' || input?.tool_name === 'PowerShell') return trackShell(input);
  const file = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path;
  if (typeof file !== 'string' || !file) return;
  const root = findProjectRoot(file);
  if (!root) return;
  const config = loadConfig(root);
  const rel = toRel(root, file);
  if (!rel || !isUiFile(config, rel)) return;
  if (config.gate === 'guard-only' && !fs.existsSync(path.join(root, '.cartographer', 'allow.json'))) return;
  addFile(root, input.agent_id ?? 'main', rel);
}

if (isMain(import.meta.url)) {
  try { track(JSON.parse(fs.readFileSync(0, 'utf8'))); } catch { /* hooks never fail */ }
  process.exitCode = 0;
}
