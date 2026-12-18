import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, toRel, isUiFile } from './lib/config.mjs';
import { buildGraph } from './lib/graph.mjs';
import { collectRoutes, listRoutes } from './lib/routes.mjs';

function readContracts(root, config) {
  const dir = path.join(root, config.testDir, 'contracts');
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { /* no contracts yet */ }
  const out = [];
  for (const n of names) {
    try {
      const c = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
      if (typeof c.route === 'string' && typeof c.state === 'string') out.push({ route: c.route, state: c.state });
    } catch { /* skip unreadable contract */ }
  }
  return out;
}

export function computeScope(root, relFiles, config, opts = {}) {
  const { entries, warnings } = collectRoutes(root, config);
  const { importers } = buildGraph(root, opts);
  const routes = new Set();
  const unmappedUi = [];
  for (const file of relFiles) {
    const seen = new Set([file]);
    const queue = [file];
    let reached = false;
    while (queue.length) {
      const f = queue.shift();
      if (entries.has(f)) { reached = true; entries.get(f).forEach((u) => routes.add(u)); continue; }
      for (const imp of importers.get(f) ?? []) if (!seen.has(imp)) { seen.add(imp); queue.push(imp); }
    }
    if (!reached && isUiFile(config, file)) unmappedUi.push(file);
  }

  const contracts = readContracts(root, config);
  let targets;
  if (unmappedUi.length) targets = contracts;
  else {
    targets = [...routes].sort().flatMap((route) =>
      ['default', ...(config.states?.[route] ?? []).map((s) => s.name)].map((state) => ({ route, state })));
  }
  const have = new Set(contracts.map((c) => `${c.route}\0${c.state}`));
  return {
    targets,
    routes: [...new Set(targets.map((t) => t.route))].sort(),
    unmappedUi,
    missingContracts: targets.filter((t) => !have.has(`${t.route}\0${t.state}`)),
    warnings,
  };
}

function main(argv) {
  let root = process.cwd(), list = false;
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root') root = path.resolve(argv[++i]);
    else if (argv[i] === '--list-routes') list = true;
    else files.push(argv[i]);
  }
  try {
    const config = loadConfig(root);
    const rels = files.map((f) => toRel(root, path.resolve(root, f))).filter((r) => r !== null);
    console.log(JSON.stringify(list ? listRoutes(root, config) : computeScope(root, rels, config)));
  } catch (e) {
    console.log(JSON.stringify({ error: e.message }));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main(process.argv.slice(2));
