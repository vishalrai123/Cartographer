import fs from 'node:fs';
import path from 'node:path';

const PAGE_RE = /^page\.(tsx|jsx|ts|js|mdx)$/;
const LAYOUT_RE = /^layout\.(tsx|jsx|ts|js|mdx)$/;

// -> { entries: Map<relFile, string[]>, warnings: string[] }
export function collectRoutes(root, config) {
  const entries = new Map();
  const warnings = [];
  const add = (file, urls) => entries.set(file, [...new Set([...(entries.get(file) ?? []), ...urls])]);

  const appDir = ['app', 'src/app'].find((d) => fs.existsSync(path.join(root, d)) && fs.statSync(path.join(root, d)).isDirectory());
  if (appDir) {
    const pages = [], layouts = []; // dir: relative to appDir ('' = root)
    const stack = [''];
    while (stack.length) {
      const dir = stack.pop();
      for (const d of fs.readdirSync(path.join(root, appDir, dir), { withFileTypes: true })) {
        if (d.isDirectory()) { if (d.name !== 'node_modules') stack.push(dir ? `${dir}/${d.name}` : d.name); }
        else if (PAGE_RE.test(d.name)) pages.push({ dir, file: `${appDir}/${dir ? dir + '/' : ''}${d.name}`, urls: [] });
        else if (LAYOUT_RE.test(d.name)) layouts.push({ dir, file: `${appDir}/${dir ? dir + '/' : ''}${d.name}` });
      }
    }
    for (const p of pages) {
      const segs = p.dir ? p.dir.split('/') : [];
      if (segs[0] === 'api' || segs.some((s) => /^\(\.{1,3}\)/.test(s))) continue; // api and intercepting routes are not routes
      const out = [];
      let ok = true;
      for (const s of segs) {
        if (/^\(.*\)$/.test(s) || s.startsWith('@')) continue;
        const m = /^\[(\[?)(\.\.\.)?([^\]]+)\]\]?$/.exec(s);
        if (!m) { out.push(s); continue; }
        const sample = config.samples?.[m[3]];
        if (sample !== undefined) out.push(String(sample));
        else if (!(m[1] && m[2])) { // optional catch-all alone maps to the parent URL
          warnings.push(`route /${segs.join('/')}: no sample for [${m[3]}]; add samples.${m[3]} to cartographer.config.json`);
          ok = false;
        }
      }
      if (!ok) continue;
      p.urls = ['/' + out.filter(Boolean).join('/')];
      add(p.file, p.urls);
    }
    for (const l of layouts) {
      const urls = pages.filter((p) => !l.dir || p.dir === l.dir || p.dir.startsWith(l.dir + '/')).flatMap((p) => p.urls);
      if (urls.length) add(l.file, urls);
    }
  }

  for (const [key, val] of Object.entries(config.routes ?? {})) {
    add(path.posix.normalize(key.replace(/\\/g, '/')).replace(/^\.\//, ''), Array.isArray(val) ? val : [val]);
  }
  return { entries, warnings };
}

export const routeEntries = (root, config) => collectRoutes(root, config).entries;

export function listRoutes(root, config) {
  const { entries, warnings } = collectRoutes(root, config);
  return { routes: [...new Set([...entries.values()].flat())].sort(), warnings };
}
