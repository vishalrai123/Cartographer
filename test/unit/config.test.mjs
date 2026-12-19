import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findProjectRoot, loadConfig, ConfigError, toRel, slug, isUiFile, CONFIG_FILE } from '../../scripts/lib/config.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cart-cfg-'));

test('findProjectRoot walks up; null without config', () => {
  const d = tmp();
  try {
    fs.mkdirSync(path.join(d, 'a', 'b'), { recursive: true });
    fs.writeFileSync(path.join(d, 'a', 'b', 'x.tsx'), '');
    assert.equal(findProjectRoot(path.join(d, 'a', 'b', 'x.tsx')), null);
    fs.writeFileSync(path.join(d, CONFIG_FILE), '{}');
    assert.equal(findProjectRoot(path.join(d, 'a', 'b', 'x.tsx')), d);
    assert.equal(findProjectRoot(path.join(d, 'a')), d);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('loadConfig fills defaults and keeps user values', () => {
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, CONFIG_FILE), JSON.stringify({ baseUrl: 'http://x:1', timeouts: { gate: 5 } }));
    const c = loadConfig(d);
    assert.equal(c.baseUrl, 'http://x:1');
    assert.equal(c.devCommand, null);
    assert.equal(c.testDir, 'tests/cartographer');
    assert.equal(c.gate, 'always');
    assert.deepEqual([c.pages, c.routes, c.samples, c.states], [[], {}, {}, {}]);
    assert.ok(c.uiExtensions.includes('.tsx') && c.uiExtensions.includes('.mdx'));
    assert.equal(c.timeouts.gate, 5);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('loadConfig defaults when file is {}', () => {
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, CONFIG_FILE), '{}');
    assert.equal(loadConfig(d).timeouts.gate, 150000);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('loadConfig throws ConfigError on invalid JSON', () => {
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, CONFIG_FILE), '{nope');
    assert.throws(() => loadConfig(d), (e) => e instanceof ConfigError && /cartographer\.config\.json: /.test(e.message));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('toRel', { skip: process.platform !== 'win32' }, () => {
  assert.equal(toRel('C:\\a b\\p', 'c:\\a b\\p\\src\\X.tsx'), 'src/X.tsx');
});

test('toRel outside root is null', () => {
  const r = path.resolve('/r');
  assert.equal(toRel(r, path.resolve('/elsewhere/x.tsx')), null);
  assert.equal(toRel(r, path.join(r, 'src', 'x.tsx')), 'src/x.tsx');
  assert.equal(toRel(r, r), '');
});

test('slug', () => {
  assert.equal(slug('/', 'default'), 'root@default');
  assert.equal(slug('/pricing', 'default'), 'pricing@default');
  assert.equal(slug('/blog/[slug]', 'holdings'), 'blog_-slug-@holdings');
});

test('isUiFile', () => {
  const c = loadConfigDefaults();
  assert.equal(isUiFile(c, 'src/a.tsx'), true);
  assert.equal(isUiFile(c, 'tests/cartographer/x.mjs'), false);
  assert.equal(isUiFile(c, 'README.md'), false);
  assert.equal(isUiFile(c, 'node_modules/p/a.js'), false);
  assert.equal(isUiFile(c, '.cartographer/a.js'), false);
});

function loadConfigDefaults() {
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, CONFIG_FILE), '{}');
    return loadConfig(d);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

test('toRel edge names', () => {
  const r = path.resolve('/r');
  assert.equal(toRel(r, path.join(r, '..eslintrc.js')), '..eslintrc.js');
  assert.equal(toRel(r, path.join(r, 'İx', 'a.tsx')), 'İx/a.tsx');
  assert.equal(toRel(r, path.resolve('/r2/x.tsx')), null);
});

test('isUiFile normalizes testDir and extension case', () => {
  const base = loadConfigDefaults();
  for (const testDir of ['./tests/c', 'tests\\c', 'tests/c/']) {
    assert.equal(isUiFile({ ...base, testDir }, 'tests/c/x.mjs'), false, testDir);
  }
  assert.equal(isUiFile(base, 'src/A.TSX'), true);
});

test('slug sanitizes state', () => assert.equal(slug('/x', 'a b'), 'x@a-b'));

test('loadConfig keeps extra timeouts and default uiExtensions', () => {
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, CONFIG_FILE), JSON.stringify({ timeouts: { gate: 5, extra: 1 } }));
    const c = loadConfig(d);
    assert.deepEqual(c.timeouts, { gate: 5, extra: 1 });
    assert.deepEqual(c.uiExtensions, ['.tsx', '.jsx', '.ts', '.js', '.mjs', '.vue', '.svelte', '.astro', '.css', '.scss', '.sass', '.less', '.html', '.mdx']);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
