import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { withProject, mutate, contractOf } from './helpers.mjs';

const T = { timeout: 240000 };
// Real Chromium per test; 2 at a time keeps the 1.5 s click timeouts reliable on Windows.
describe('engine acceptance', { concurrency: 2 }, () => {
const find = (res, s, reason, control) => (res.results[s]?.regressions ?? []).filter((r) => r.reason === reason && (!control || r.control === control));
const dump = (res) => res.output.slice(-3000);
const ctl = (c, id) => c.controls.find((x) => x.id === id);

test('capture is deterministic', T, () => withProject('deterministic', async (p) => {
  const a = await p.update();
  assert.equal(a.code, 0, dump(a));
  const first = JSON.stringify(['root@default', 'root@holdings', 'pricing@default'].map((s) => contractOf(p.root, s)));
  const b = await p.update();
  assert.equal(b.code, 0, dump(b));
  assert.equal(JSON.stringify(['root@default', 'root@holdings', 'pricing@default'].map((s) => contractOf(p.root, s))), first);
}));

test('capture never sends mutating requests', T, () => withProject('no-posts', async (p) => {
  const a = await p.update();
  assert.equal(a.code, 0, dump(a));
  assert.equal(p.server.requests.filter((r) => r.method === 'POST').length, 0);
  assert.ok(p.server.requests.some((r) => r.path === '/api/holdings'));
}));

test('records effects', T, () => withProject('effects', async (p) => {
  assert.equal((await p.update()).code, 0);
  const root = contractOf(p.root, 'root@default');
  assert.deepEqual(ctl(root, 'refresh').effect, { kind: 'request', method: 'GET', url: '/api/holdings' });
  assert.deepEqual(ctl(root, 'about').effect, { kind: 'href', value: '/about' });
  assert.deepEqual(ctl(root, 'delete').effect, { kind: 'request', method: 'POST', url: '/api/delete' });
  const pricing = contractOf(p.root, 'pricing@default');
  assert.deepEqual(ctl(pricing, 'save-draft').effect, { kind: 'dom', change: 'dialog' });
  assert.deepEqual(ctl(pricing, 'checkout').effect, { kind: 'request', method: 'POST', url: '/api/checkout' });
  assert.deepEqual(ctl(contractOf(p.root, 'root@holdings'), 'sort-by-p-l').effect, { kind: 'dom', change: 'mutation' });
}));

test('removed', T, () => withProject('removed', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'index.html', '<button id="refresh">Refresh</button>', '');
  const r = await p.check();
  assert.notEqual(r.code, 0);
  assert.ok(find(r, 'root@default', 'REMOVED', 'refresh').length >= 1, dump(r));
}));

test('renamed', T, () => withProject('renamed', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'index.html', '>Refresh<', '>Reload<');
  const r = await p.check();
  const hit = find(r, 'root@default', 'RENAMED', 'refresh');
  assert.ok(hit.length >= 1, dump(r));
  assert.match(hit[0].detail, /Reload/);
}));

test('effect lost', T, () => withProject('effect-lost', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'src/index.js', "document.getElementById('sort')?.addEventListener('click', sortRows);", '');
  const r = await p.check();
  assert.equal(find(r, 'root@holdings', 'EFFECT_LOST', 'sort-by-p-l').length, 1, dump(r));
}));

test('effect changed', T, () => withProject('effect-changed', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'src/index.js', "load('/api/holdings'));", "load('/api/holdings2'));");
  const r = await p.check();
  assert.equal(find(r, 'root@default', 'EFFECT_CHANGED', 'refresh').length, 1, dump(r));
}));

test('obscured', T, () => withProject('obscured', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'src/style.css', '/* end */', '.overlay { position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: 99; }');
  mutate(p.root, 'index.html', '</body>', '<div class="overlay"></div></body>');
  const r = await p.check();
  const hit = find(r, 'root@default', 'OBSCURED', 'refresh');
  assert.ok(hit.length >= 1, dump(r));
  assert.match(hit[0].detail, /div\.overlay/);
}));

test('hidden on mobile', T, () => withProject('hidden-mobile', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'src/style.css', '/* end */', '@media (max-width:480px){#refresh{display:none}}');
  const r = await p.check();
  const hit = find(r, 'root@default', 'HIDDEN', 'refresh');
  assert.deepEqual(hit.map((h) => h.vp), ['mobile'], dump(r));
}));

test('zero size', T, () => withProject('zero-size', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'src/style.css', '/* end */', '#refresh{width:0;height:0;padding:0;border:0;overflow:hidden}');
  const r = await p.check();
  assert.ok(find(r, 'root@default', 'ZERO_SIZE', 'refresh').length >= 1, dump(r));
}));

test('page error', T, () => withProject('page-error', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'src/components/header.js', 'export function', "throw new Error('boom');\nexport function");
  const r = await p.check();
  assert.ok(find(r, 'root@default', 'PAGE_ERROR').length >= 1, dump(r));
  assert.ok(find(r, 'pricing@default', 'PAGE_ERROR').length >= 1, dump(r));
}));

test('additions pass', T, () => withProject('additions', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'index.html', '</main>', '<button id="extra">Extra</button></main>');
  const r = await p.check();
  assert.equal(r.code, 0, dump(r));
  assert.ok(r.results['root@default'].newControls >= 1);
}));

test('state covered', T, () => withProject('state', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'index.html', '<button id="sort">Sort by P&amp;L</button>', '');
  const r = await p.check();
  assert.ok(find(r, 'root@holdings', 'REMOVED', 'sort-by-p-l').length >= 1, dump(r));
  assert.equal(find(r, 'root@default', 'REMOVED').length, 0);
}));

test('HAR replay', T, () => withProject('har', async (p) => {
  assert.equal((await p.update()).code, 0);
  assert.ok(fs.existsSync(path.join(p.root, 'tests/cartographer/contracts/root@default.desktop.har')));
  await p.restart({ failApi: true });
  const r = await p.check();
  assert.equal(r.code, 0, dump(r));
}));

test('human re-baseline', T, () => withProject('rebaseline', async (p) => {
  assert.equal((await p.update()).code, 0);
  mutate(p.root, 'index.html', '<button id="refresh">Refresh</button>', '');
  assert.equal((await p.update()).code, 0);
  assert.ok(!contractOf(p.root, 'root@default').controls.some((c) => c.id === 'refresh'));
  const r = await p.check();
  assert.equal(r.code, 0, dump(r));
}));
});
