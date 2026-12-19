import test from 'node:test';
import assert from 'node:assert/strict';
import { slug as engineSlug } from '../../templates/engine/browser.mjs';
import { slug } from '../../scripts/lib/config.mjs';

test('engine slug matches scripts slug', () => {
  for (const [r, s] of [['/', 'default'], ['/blog/[slug]', 'holdings'], ['/pricing', 'a b']]) assert.equal(engineSlug(r, s), slug(r, s));
  assert.equal(engineSlug('/', 'default'), 'root@default');
});

import { scrubHar, scrubHarFile, cleanUrl, rscTarget } from '../../templates/engine/browser.mjs';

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

test('scrubHar redacts secret-named headers, request.url and queryString params', () => {
  const har = { log: { entries: [{
    request: { url: 'http://x/api?token=abc&page=2&API_KEY=k', queryString: [{ name: 'token', value: 'abc' }, { name: 'page', value: '2' }],
      headers: [{ name: 'X-CSRF-Token', value: 'c' }, { name: 'x-session-id', value: 's' }, { name: 'X-Secret', value: 'z' }, { name: 'Accept', value: '*/*' }] },
    response: { headers: [{ name: 'content-type', value: 'json' }], content: { text: '{}' } },
  }] } };
  const out = scrubHar(har).log.entries[0];
  assert.equal(out.request.url, 'http://x/api?token=redacted&page=2&API_KEY=redacted');
  assert.deepEqual(out.request.queryString, [{ name: 'token', value: 'redacted' }, { name: 'page', value: '2' }]);
  assert.deepEqual(out.request.headers, [{ name: 'Accept', value: '*/*' }]);
});

test('scrubHarFile deletes an unparseable HAR instead of leaving it raw', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cart-har-'));
  try {
    const bad = path.join(d, 'a.har'), good = path.join(d, 'b.har');
    fs.writeFileSync(bad, '{"log": cookie=secret');
    fs.writeFileSync(good, JSON.stringify({ log: { entries: [{ request: { headers: [{ name: 'Cookie', value: 'x' }] } }] } }));
    scrubHarFile(bad); scrubHarFile(good);
    assert.equal(fs.existsSync(bad), false);
    assert.deepEqual(JSON.parse(fs.readFileSync(good, 'utf8')).log.entries[0].request.headers, []);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
