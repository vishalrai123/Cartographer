import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProjectRoot, loadConfig, toRel, isUiFile } from '../scripts/lib/config.mjs';
import { addFile } from '../scripts/lib/state.mjs';

export function track(input) {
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

function isMain() {
  try {
    const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
    return norm(fs.realpathSync(process.argv[1])) === norm(fs.realpathSync(fileURLToPath(import.meta.url)));
  } catch { return false; }
}

if (isMain()) {
  try { track(JSON.parse(fs.readFileSync(0, 'utf8'))); } catch { /* hooks never fail */ }
  process.exit(0);
}
