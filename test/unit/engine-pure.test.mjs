import test from 'node:test';
import assert from 'node:assert/strict';
import { controlId, chooseLocator, mergeIds, normalizeUrl } from '../../templates/engine/contract.mjs';
import { compareEffect, stateCandidates, formatFailure } from '../../templates/engine/classify.mjs';

const raw = (o) => ({ tag: 'button', role: 'button', name: 'Save', css: 'main > button', disabled: false,
  roleNameUnique: false, testIdUnique: false, idUnique: false, ...o });

test('chooseLocator order', () => {
  assert.deepEqual(chooseLocator(raw({ roleNameUnique: true, testId: 't', testIdUnique: true })).locator, { role: 'button', name: 'Save' });
  const r = chooseLocator(raw({ testId: 't', testIdUnique: true, id: 'i', idUnique: true }));
  assert.deepEqual(r.locator, { testId: 't' });
  assert.equal(r.weak, false);
  assert.deepEqual(chooseLocator(raw({ id: 'i', idUnique: true })).locator, { id: 'i' });
  const w = chooseLocator(raw({}));
  assert.deepEqual(w.locator, { css: 'main > button' });
  assert.equal(w.weak, true);
  assert.deepEqual(w.hints, { css: 'main > button', role: 'button', name: 'Save' });
});

test('controlId kebab + dedupe', () => {
  const t = new Set();
  assert.equal(controlId({ name: 'Save' }, t), 'save');
  assert.equal(controlId({ name: 'Save' }, t), 'save-2');
  assert.equal(controlId({ name: 'Save' }, t), 'save-3');
  assert.equal(controlId({ name: 'Sort by P&L' }, t), 'sort-by-p-l');
  assert.equal(controlId({ name: 'Save (draft)' }, t), 'save-draft');
  assert.equal(controlId({ name: '', testId: 'x_y' }, t), 'x-y');
  assert.equal(controlId({ name: '', id: 'q' }, t), 'q');
  assert.equal(controlId({ name: '' }, t), 'control');
  assert.equal(controlId({ name: 'a'.repeat(60) }, t).length, 40);
});

test('mergeIds', () => {
  const c = (id, locator) => ({ id, locator, hints: {}, viewports: ['desktop'], effect: { kind: 'none' } });
  const old = { controls: [c('keep', { testId: 'a' })] };
  const fresh = { controls: [c('save', { testId: 'a' }), c('other', { testId: 'b' })] };
  const m = mergeIds(old, fresh);
  assert.deepEqual(m.controls.map((x) => x.id), ['keep', 'other']);
  assert.deepEqual(mergeIds(null, fresh), fresh);
});

test('mergeIds avoids collisions with kept ids', () => {
  const c = (id, locator) => ({ id, locator });
  const m = mergeIds({ controls: [c('save', { testId: 'b' })] }, { controls: [c('save', { testId: 'a' }), c('save-2', { testId: 'b' })] });
  assert.deepEqual(m.controls.map((x) => x.id), ['save-2', 'save']);
});

test('normalizeUrl', () => {
  assert.equal(normalizeUrl('http://localhost:3000/api/x?y=1#h', 'http://localhost:3000'), '/api/x?y=1');
  assert.equal(normalizeUrl('https://other.com/a?b#h', 'http://localhost:3000'), 'https://other.com/a?b');
});

test('compareEffect', () => {
  const href = (value) => ({ kind: 'href', value });
  assert.equal(compareEffect(href('/a'), href('/a')), null);
  assert.deepEqual(compareEffect(href('/a'), href('/b')), { reason: 'EFFECT_CHANGED', detail: 'expected href /a, got href /b' });
  const req = (method, url) => ({ kind: 'request', method, url });
  assert.equal(compareEffect(req('POST', '/x'), req('POST', '/x')), null);
  assert.equal(compareEffect(req('POST', '/x'), req('PUT', '/x')).reason, 'EFFECT_CHANGED');
  assert.equal(compareEffect(req('POST', '/x'), { kind: 'none' }).reason, 'EFFECT_LOST');
  assert.equal(compareEffect(req('POST', '/x'), href('/x')).reason, 'EFFECT_CHANGED');
  assert.equal(compareEffect({ kind: 'dom', change: 'dialog' }, { kind: 'dom', change: 'expanded' }).reason, 'EFFECT_CHANGED');
  assert.equal(compareEffect({ kind: 'url', value: '/a' }, { kind: 'url', value: '/a' }), null);
  assert.equal(compareEffect({ kind: 'skipped', why: 'deny' }, { kind: 'none' }), null);
  assert.equal(compareEffect({ kind: 'none' }, href('/a')), null);
});

test('stateCandidates', () => {
  const out = stateCandidates([
    raw({ role: 'tab', name: 'Billing', testId: 'tab-b', testIdUnique: true }),
    raw({ name: 'Options', ariaHaspopup: 'menu', roleNameUnique: true }),
    raw({ name: 'Edit', ariaControls: 'dlg', controlsDialog: true, id: 'e', idUnique: true }),
    raw({ name: 'Plain' }),
  ]);
  assert.deepEqual(out, [
    { kind: 'tab', locator: { testId: 'tab-b' }, name: 'Billing' },
    { kind: 'menu', locator: { role: 'button', name: 'Options' }, name: 'Options' },
    { kind: 'dialog', locator: { id: 'e' }, name: 'Edit' },
  ]);
  assert.deepEqual(stateCandidates([raw({ role: 'tab', name: 'Overview', ariaSelected: 'true', testId: 'tab-o', testIdUnique: true })]), []);
  assert.equal(stateCandidates([raw({ name: 'Open settings', ariaHaspopup: 'dialog' })])[0].kind, 'dialog');
  assert.equal(stateCandidates([raw({ name: 'x', ariaExpanded: 'false' })])[0].kind, 'menu');
});

test('formatFailure', () => {
  assert.equal(formatFailure([]), '');
  const s = formatFailure([
    { route: '/p', state: 'default', vp: 'desktop', control: 'c', name: 'Sort by P&L', role: 'button', reason: 'REMOVED', gating: true },
    { route: '/p', state: 'default', vp: 'mobile', control: 'd', name: 'Go', reason: 'HIDDEN', detail: 'display none', gating: true },
  ]);
  assert.equal(s, [
    'Cartographer found 2 regression(s) on /p@default:',
    'desktop REMOVED button "Sort by P&L"',
    'mobile HIDDEN "Go" — display none',
  ].join('\n'));
});
