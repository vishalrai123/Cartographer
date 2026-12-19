import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadConfig, toRel } from './config.mjs';

const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'out', 'coverage', '.cartographer']);
const RESOLVE_EXTS = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.vue', '.svelte', '.css', '.scss'];
const PARSE_EXTS = new Set(['.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '.astro', '.mdx']);
const TS_EXTS = new Set(['.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs', '.mts', '.cts']);
const CACHE_FILE = '.cartographer/graph.json';
const IMPORT_RE = /(?:\bimport\s*(?:[^'"()]*?\bfrom\s*)?|\bexport\s[^'"()]*?\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g;

function loadTs(root) {
  try {
    const ts = createRequire(path.join(root, 'package.json'))('typescript');
    return typeof ts?.preProcessFile === 'function' ? ts : null;
  } catch { return null; }
}

function stripJsonc(text) {
  return text
    .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s ?? '')
    .replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (m, s, tail) => s ?? tail);
}

// Reads compilerOptions.baseUrl/paths following relative `extends`; abs dirs for each.
function readPathOptions(file, seen = new Set()) {
  if (seen.has(file)) return {};
  seen.add(file);
  let json;
  try { json = JSON.parse(stripJsonc(fs.readFileSync(file, 'utf8'))); } catch { return {}; }
  const dir = path.dirname(file);
  let out = {};
  if (typeof json.extends === 'string' && json.extends.startsWith('.')) {
    let ext = path.resolve(dir, json.extends);
    if (!fs.existsSync(ext) && fs.existsSync(ext + '.json')) ext += '.json';
    out = readPathOptions(ext, seen);
  }
  const co = json.compilerOptions ?? {};
  if (typeof co.baseUrl === 'string') out.baseUrl = path.resolve(dir, co.baseUrl);
  if (co.paths && typeof co.paths === 'object') { out.paths = co.paths; out.pathsBase = dir; }
  return out;
}

function projectConfigFile(root) {
  return ['tsconfig.json', 'jsconfig.json'].map((f) => path.join(root, f)).find((f) => fs.existsSync(f)) ?? null;
}

function walk(root, skipRel) {
  const files = [];
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    for (const d of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) { if (!SKIP_DIRS.has(d.name) && r !== skipRel) stack.push(r); }
      else if (d.isFile()) files.push(r);
    }
  }
  return files;
}

function specifiers(ts, rel, text) {
  if (ts && TS_EXTS.has(path.posix.extname(rel))) {
    return ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
  }
  return [...text.matchAll(IMPORT_RE)].map((m) => m[2]);
}

export function buildGraph(root, opts = {}) {
  root = path.resolve(root);
  const ts = opts.ts === undefined ? loadTs(root) : opts.ts?.preProcessFile ? opts.ts : null;
  let testDir = 'tests/cartographer';
  try { testDir = loadConfig(root).testDir.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''); } catch { /* no config: default */ }

  const files = walk(root, testDir);
  const fileSet = new Set(files);

  // Resolution
  const cfgFile = projectConfigFile(root);
  let tsOptions = null, moduleCache = null, pathOpts = {};
  if (ts) {
    tsOptions = { allowJs: true };
    if (cfgFile) {
      const cfg = ts.readConfigFile(cfgFile, ts.sys.readFile);
      if (!cfg.error) {
        const parsed = ts.parseJsonConfigFileContent({ ...cfg.config, include: [], files: [] }, ts.sys, path.dirname(cfgFile));
        tsOptions = { ...parsed.options, allowJs: true };
      }
    }
    if (!tsOptions.moduleResolution || tsOptions.moduleResolution === ts.ModuleResolutionKind.Classic) {
      tsOptions.moduleResolution = ts.ModuleResolutionKind.Bundler ?? ts.ModuleResolutionKind.Node10;
    }
    moduleCache = ts.createModuleResolutionCache(root, (s) => s, tsOptions);
  }
  if (cfgFile) pathOpts = readPathOptions(cfgFile); // also the fallback when ts resolves nothing (aliased .css/.vue)

  const tryPath = (base) => {
    if (fileSet.has(base)) return base;
    for (const e of RESOLVE_EXTS) if (fileSet.has(base + e)) return base + e;
    const stem = base.replace(/\.(m?js|jsx)$/, ''); // TS-style './x.js' -> x.ts / x.tsx
    if (stem !== base) for (const e of RESOLVE_EXTS) if (fileSet.has(stem + e)) return stem + e;
    for (const e of RESOLVE_EXTS) if (fileSet.has(`${base}/index${e}`)) return `${base}/index${e}`;
    return null;
  };
  const absToRel = (abs) => { const r = toRel(root, abs); return r !== null && fileSet.has(r) ? r : null; };

  const resolve = (from, spec) => {
    spec = spec.replace(/[?#].*$/, '');
    if (spec.startsWith('.')) {
      const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
      return base.startsWith('..') ? null : tryPath(base);
    }
    if (ts) {
      const r = ts.resolveModuleName(spec, path.join(root, from), tsOptions, ts.sys, moduleCache).resolvedModule;
      const hit = r && !r.isExternalLibraryImport && !r.resolvedFileName.endsWith('.d.ts') ? absToRel(r.resolvedFileName) : null;
      if (hit) return hit;
    }
    const cands = [];
    for (const [pat, targets] of Object.entries(pathOpts.paths ?? {})) {
      const star = pat.indexOf('*');
      const [pre, post] = star < 0 ? [pat, null] : [pat.slice(0, star), pat.slice(star + 1)];
      const match = post === null ? spec === pat && '' : spec.startsWith(pre) && spec.endsWith(post) && spec.length >= pre.length + post.length && spec.slice(pre.length, spec.length - post.length);
      if (match === false || match === null) continue;
      for (const t of targets) cands.push(path.resolve(pathOpts.baseUrl ?? pathOpts.pathsBase, t.replace('*', match)));
    }
    if (pathOpts.baseUrl) cands.push(path.resolve(pathOpts.baseUrl, spec));
    for (const c of cands) { const r = toRel(root, c); const hit = r === null ? null : tryPath(r); if (hit) return hit; }
    return null;
  };

  // Cache holds raw specifiers (resolution depends on other files, so it reruns every time).
  const mode = ts ? 'ts' : 're';
  let cache = {};
  try {
    const c = JSON.parse(fs.readFileSync(path.join(root, CACHE_FILE), 'utf8'));
    if (c.mode === mode) cache = c.files;
  } catch { /* none or corrupt */ }
  const next = {};
  let parsed = 0, total = 0;
  const importers = new Map();
  for (const rel of files) {
    if (!PARSE_EXTS.has(path.posix.extname(rel))) continue;
    total++;
    const mtimeMs = fs.statSync(path.join(root, rel)).mtimeMs;
    let ent = cache[rel];
    if (!ent || ent.mtimeMs !== mtimeMs) {
      parsed++;
      ent = { mtimeMs, deps: [...new Set(specifiers(ts, rel, fs.readFileSync(path.join(root, rel), 'utf8')))] };
    }
    next[rel] = ent;
    for (const spec of ent.deps) {
      const dep = resolve(rel, spec);
      if (dep && dep !== rel) (importers.get(dep) ?? importers.set(dep, new Set()).get(dep)).add(rel);
    }
  }
  if (parsed > 0 || Object.keys(cache).length !== total) {
    fs.mkdirSync(path.join(root, '.cartographer'), { recursive: true });
    fs.writeFileSync(path.join(root, CACHE_FILE), JSON.stringify({ mode, files: next }));
  }
  return { importers, files, stats: { parsed, total } };
}
