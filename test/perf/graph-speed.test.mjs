import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildGraph } from '../../scripts/lib/graph.mjs';

const TMP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.tmp');
const ts = createRequire(import.meta.url)('typescript');
const MODES = [['with ts', { ts }], ['without ts', { ts: null }]];
const rm = (dir) => fs.rmSync(dir, { recursive: true, force: true });

test('graph speed: 2000 files', () => {
  const root = path.join(TMP, 'graph-speed');
  rm(root);
  try {
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    for (let i = 0; i < 2000; i++) {
      const dep = i < 1999 ? `import { v${i + 1} } from './f${i + 1}';\n` : '';
      fs.writeFileSync(path.join(root, `src/f${i}.ts`), `${dep}export const v${i} = ${i};\n`);
    }
    for (const [label, opts] of MODES) {
      rm(path.join(root, '.cartographer'));
      let t0 = performance.now();
      const g = buildGraph(root, opts);
      const cold = performance.now() - t0;
      assert.ok(g.importers.get('src/f1999.ts').has('src/f1998.ts'));
      t0 = performance.now();
      const g2 = buildGraph(root, opts);
      const warm = performance.now() - t0;
      assert.equal(g2.stats.parsed, 0);
      console.log(`${label}: cold ${cold.toFixed(0)}ms, cached ${warm.toFixed(0)}ms`);
      assert.ok(cold < 10000, `${label} cold ${cold}ms`);
      assert.ok(warm < 1000, `${label} cached ${warm}ms`);
    }
  } finally { rm(root); }
});

