import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => JSON.parse(readFileSync(path.join(root, p), 'utf8'));

test('plugin.json declares name, version and description', () => {
  const plugin = read('.claude-plugin/plugin.json');
  assert.equal(plugin.name, 'cartographer');
  assert.equal(plugin.version, '0.2.0');
  assert.ok(typeof plugin.description === 'string' && plugin.description.length > 0);
});

test('marketplace.json lists cartographer plugin at repo root', () => {
  const market = read('.claude-plugin/marketplace.json');
  assert.equal(market.name, 'cartographer');
  assert.equal(market.plugins[0].name, 'cartographer');
  assert.equal(market.plugins[0].source, './');
});
