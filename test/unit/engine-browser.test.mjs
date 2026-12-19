import test from 'node:test';
import assert from 'node:assert/strict';
import { slug as engineSlug } from '../../templates/engine/browser.mjs';
import { slug } from '../../scripts/lib/config.mjs';

test('engine slug matches scripts slug', () => {
  for (const [r, s] of [['/', 'default'], ['/blog/[slug]', 'holdings'], ['/pricing', 'a b']]) assert.equal(engineSlug(r, s), slug(r, s));
  assert.equal(engineSlug('/', 'default'), 'root@default');
});

import { scrubHar, cleanUrl, rscTarget } from '../../templates/engine/browser.mjs';

test('scrubHar removes credential headers and cookie arrays, keeps the rest', () => {
  const har = { log: { entries: [{
    request: { url: 'http://x/api', headers: [{ name: 'Cookie', value: 'a=1' }, { name: 'Accept', value: '*/*' }, { name: 'AUTHORIZATION', value: 'b' }], cookies: [{ name: 'a' }] },
    response: { headers: [{ name: 'Set-Cookie', value: 'sid=1' }, { name: 'X-Api-Key', value: 'k' }, { name: 'content-type', value: 'json' }, { name: 'proxy-authorization', value: 'z' }], cookies: [{ name: 'sid' }], content: { text: '{}' } },
  }] } };
  const out = scrubHar(har).log.entries[0];
  assert.deepEqual(out.request.headers, [{ name: 'Accept', value: '*/*' }]);
  assert.deepEqual(out.response.headers, [{ name: 'content-type', value: 'json' }]);
  assert.deepEqual([out.request.cookies, out.response.cookies], [[], []]);
  assert.equal(out.response.content.text, '{}');
});

test('cleanUrl strips cache busters only', () => {
  assert.equal(cleanUrl('http://h:1/api/p?_=123&a=1&ts=5', 'http://h:1'), '/api/p?a=1');
  assert.equal(cleanUrl('http://h:1/api/p?_rsc=x', 'http://h:1'), '/api/p');
});

test('rscTarget: router RSC fetch is a navigation, prefetch and plain fetches are not', () => {
  assert.equal(rscTarget('http://h:1/target?_rsc=abc12', 'http://h:1'), '/target');
  assert.equal(rscTarget('http://h:1/target?a=1&_rsc=x', 'http://h:1'), '/target?a=1');
  assert.equal(rscTarget('http://h:1/target?_rsc=x', 'http://h:1', { 'next-router-prefetch': '1' }), null);
  assert.equal(rscTarget('http://h:1/api/x', 'http://h:1'), null);
});
