import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_FILE = 'cartographer.config.json';

export class ConfigError extends Error {
  constructor(message) { super(message); this.name = 'ConfigError'; }
}

export function findProjectRoot(startPath) {
  let dir = path.resolve(startPath);
  try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = path.dirname(dir); }
  for (;;) {
    if (fs.existsSync(path.join(dir, CONFIG_FILE))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

const DEFAULTS = {
  baseUrl: 'http://localhost:3000',
  devCommand: null,
  testDir: 'tests/cartographer',
  gate: 'always',
  pages: [],
  routes: {},
  samples: {},
  states: {},
  uiExtensions: ['.tsx', '.jsx', '.ts', '.js', '.mjs', '.vue', '.svelte', '.astro', '.css', '.scss', '.sass', '.less', '.html', '.mdx'],
  timeouts: { gate: 150000 },
};

export function loadConfig(root) {
  let user;
  try {
    user = JSON.parse(fs.readFileSync(path.join(root, CONFIG_FILE), 'utf8'));
  } catch (e) {
    throw new ConfigError(`${CONFIG_FILE}: ${e.message}`);
  }
  if (user === null || typeof user !== 'object' || Array.isArray(user)) throw new ConfigError(`${CONFIG_FILE}: expected a JSON object`);
  return { ...structuredClone(DEFAULTS), ...user, timeouts: { ...DEFAULTS.timeouts, ...user.timeouts } };
}

export function toRel(root, p) {
  // path.win32.relative is already case-insensitive on drive letters and names.
  const rel = path.relative(path.resolve(root), path.resolve(p));
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

const clean = (s) => s.replace(/[^A-Za-z0-9_-]/g, '-');

export function slug(route, state) {
  const r = route === '/' ? 'root' : clean(route.replace(/^\//, '').replace(/\//g, '_'));
  return `${r}@${clean(state)}`;
}

export function isUiFile(config, rel) {
  if (!config.uiExtensions.includes(path.posix.extname(rel).toLowerCase())) return false;
  const td = path.posix.normalize(config.testDir.replace(/\\/g, '/')).replace(/^\.\//, '').replace(/\/+$/, '');
  return !(rel.startsWith(td + '/') || rel.startsWith('.cartographer/') || rel.startsWith('node_modules/'));
}
