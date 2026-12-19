import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// True when the module at importMetaUrl is the entry script (realpath, case-insensitive on win32).
export function isMain(importMetaUrl) {
  try {
    const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
    return norm(fs.realpathSync(process.argv[1])) === norm(fs.realpathSync(fileURLToPath(importMetaUrl)));
  } catch { return false; }
}
