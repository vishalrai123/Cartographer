import test from 'node:test';
import assert from 'node:assert/strict';
import { slug as engineSlug } from '../../templates/engine/browser.mjs';
import { slug } from '../../scripts/lib/config.mjs';

test('engine slug matches scripts slug', () => {
  for (const [r, s] of [['/', 'default'], ['/blog/[slug]', 'holdings'], ['/pricing', 'a b']]) assert.equal(engineSlug(r, s), slug(r, s));
  assert.equal(engineSlug('/', 'default'), 'root@default');
});
