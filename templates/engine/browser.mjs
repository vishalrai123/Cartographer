// cartographer-engine 0.1.0
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { expect } from '@playwright/test';
import { chooseLocator, controlId, normalizeUrl } from './contract.mjs';
import { compareEffect, stateCandidates } from './classify.mjs';

export const SELECTOR = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch], [role=radio], [role=combobox], [data-testid]';
const STATIC_EXT = 'js|css|map|png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf';
const INPUT_ROLES = new Set(['textbox', 'combobox', 'searchbox', 'spinbutton', 'slider', 'listbox']);
const isMutating = (m) => !['GET', 'HEAD', 'OPTIONS'].includes(m);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const attrEsc = (s) => String(s).replace(/["\\]/g, '\\$&');

/** Same rule as scripts/lib/config.mjs slug() (the engine cannot import scripts/; a unit test pins them). */
export function slug(route, state) {
  const clean = (s) => s.replace(/[^A-Za-z0-9_-]/g, '-');
  const r = route === '/' ? 'root' : clean(route.replace(/^\//, '').replace(/\//g, '_'));
  return `${r}@${clean(state)}`;
}

export function locatorFor(page, spec) {
  if (spec.role) return page.getByRole(spec.role, { name: spec.name, exact: true, includeHidden: true });
  if (spec.testId) return page.getByTestId(spec.testId);
  if (spec.id) return page.locator(`[id="${attrEsc(spec.id)}"]`);
  return page.locator(spec.css);
}

// Runs in the page (CSP-safe: no eval). `root` is the element the locator resolved to.
function inPage(root, arg) {
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const textOf = (n) => {
    let out = '';
    for (const c of n.childNodes) {
      if (c.nodeType === 3) out += c.data;
      else if (c.nodeType === 1) {
        if (['SELECT', 'TEXTAREA', 'SCRIPT', 'STYLE'].includes(c.tagName) || c.getAttribute('aria-hidden') === 'true') continue;
        const cs = getComputedStyle(c);
        if (cs.display === 'none') continue;
        const t = c.getAttribute('aria-label') || (c.tagName === 'IMG' ? c.getAttribute('alt') : '') || textOf(c);
        out += cs.display.startsWith('inline') ? t : ` ${t} `;
      }
    }
    return out;
  };
  const roleOf = (el) => {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.trim().split(/\s+/)[0];
    const tag = el.tagName;
    if (tag === 'BUTTON') return 'button';
    if (tag === 'A') return el.hasAttribute('href') ? 'link' : '';
    if (tag === 'SELECT') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (tag === 'TEXTAREA') return 'textbox';
    if (tag === 'INPUT') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image'].includes(t)) return 'button';
      if (t === 'checkbox' || t === 'radio') return t;
      if (t === 'range') return 'slider';
      if (t === 'number') return 'spinbutton';
      if (el.hasAttribute('list')) return 'combobox';
      if (t === 'search') return 'searchbox';
      if (['text', 'email', 'tel', 'url'].includes(t)) return 'textbox';
    }
    return '';
  };
  const nameOf = (el) => {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = clean(lb.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean)
        .map((e) => e.getAttribute('aria-label') || textOf(e)).join(' '));
      if (t) return t;
    }
    const al = clean(el.getAttribute('aria-label'));
    if (al) return al;
    if (el.labels && el.labels.length) {
      const t = clean([...el.labels].map(textOf).join(' '));
      if (t) return t;
    }
    const tag = el.tagName;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'INPUT' && ['button', 'submit', 'reset'].includes(type)) return clean(el.value) || (type === 'submit' ? 'Submit' : type === 'reset' ? 'Reset' : '');
    if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
      const t = clean(textOf(el));
      if (t) return t;
    }
    return clean(el.getAttribute('alt')) || clean(el.getAttribute('title')) || clean(el.getAttribute('placeholder'));
  };
  const cssOf = (el) => {
    const anchor = (n) => n.id ? `#${CSS.escape(n.id)}` : n.getAttribute('data-testid') ? `[data-testid="${n.getAttribute('data-testid').replace(/["\\]/g, '\\$&')}"]` : null;
    const parts = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const a = anchor(n);
      if (a) { parts.unshift(a); break; }
      if (n === document.body) { parts.unshift('body'); break; }
      let i = 1;
      for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
      parts.unshift(`${n.tagName.toLowerCase()}:nth-of-type(${i})`);
    }
    return parts.join(' > ');
  };
  const isHidden = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.hasAttribute('hidden') || getComputedStyle(n).display === 'none') return true;
    }
    const v = getComputedStyle(el).visibility;
    return v === 'hidden' || v === 'collapse';
  };
  const disabledOf = (el) => el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true';

  if (arg.mode === 'collect') {
    const out = [];
    for (const el of document.querySelectorAll(arg.selector)) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || isHidden(el)) continue;
      el.setAttribute('data-cg-i', String(out.length));
      const tag = el.tagName.toLowerCase();
      const ae = el.getAttribute('aria-expanded');
      const ac = el.getAttribute('aria-controls');
      const tgt = ac ? document.getElementById(ac.trim().split(/\s+/)[0]) : null;
      out.push({
        tag, role: roleOf(el), name: nameOf(el),
        testId: el.getAttribute('data-testid') || undefined, id: el.id || undefined, css: cssOf(el),
        href: tag === 'a' ? el.getAttribute('href') ?? undefined : undefined,
        disabled: disabledOf(el),
        ariaExpanded: ae === 'true' || ae === 'false' ? ae : null,
        ariaHaspopup: el.getAttribute('aria-haspopup'), ariaControls: ac,
        controlsDialog: !!tgt && (tgt.tagName === 'DIALOG' || /dialog/.test(tgt.getAttribute('role') || '')),
      });
    }
    return out;
  }
  if (arg.mode === 'name') return { name: nameOf(root), role: roleOf(root) };
  if (arg.mode === 'state') {
    const r = root.getBoundingClientRect();
    return { hidden: isHidden(root), zero: !r.width || !r.height, disabled: disabledOf(root) };
  }
  if (arg.mode === 'obscured') {
    const r = root.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || top === root || root.contains(top)) return null;
    const label = top.closest('label');
    if (label && label.control === root) return null;
    return top.tagName.toLowerCase() + (top.id ? `#${top.id}` : '') + [...top.classList].map((c) => `.${c}`).join('');
  }
  return null;
}

const INIT = () => {
  const cg = (window.__cg = { n: 0, last: Date.now() });
  const f = window.fetch;
  if (f) {
    window.fetch = function (...a) {
      cg.n++; cg.last = Date.now();
      return f.apply(this, a).finally(() => { cg.n--; cg.last = Date.now(); });
    };
  }
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...a) {
    cg.n++; cg.last = Date.now();
    this.addEventListener('loadend', () => { cg.n--; cg.last = Date.now(); });
    return send.apply(this, a);
  };
};

async function settle(page, ms) {
  await page.waitForFunction(() => !window.__cg || (window.__cg.n === 0 && Date.now() - window.__cg.last >= 500),
    null, { timeout: ms, polling: 100 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
}

export async function openState(context, baseUrl, route, steps = [], opts = {}) {
  const ms = opts.timeouts?.settle ?? 10000;
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e?.message ?? e).split('\n')[0].trim()));
  try {
    await page.addInitScript(INIT);
    const res = await page.goto(new URL(route, baseUrl).href, { waitUntil: 'load', timeout: Math.max(ms, 15000) });
    if (!res || res.status() >= 400) throw new Error(`HTTP ${res ? res.status() : 'none'} for ${route}`);
    await settle(page, ms);
    for (const s of steps) {
      if (s.click) await locatorFor(page, s.click).first().click({ timeout: 5000 });
      else if (s.fill) await locatorFor(page, s.fill.locator).first().fill(s.fill.value, { timeout: 5000 });
      else if (s.press) await page.keyboard.press(s.press);
      else if (s.hover) await locatorFor(page, s.hover).first().hover({ timeout: 5000 });
      await settle(page, ms);
    }
  } catch (e) {
    await page.close().catch(() => {});
    throw e;
  }
  return { page, pageErrors };
}

export async function installNetworkGuard(context, { record } = {}) {
  await context.route('**/*', (route) => {
    const req = route.request();
    if (!isMutating(req.method())) return route.fallback();
    record?.(req);
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

export async function installData(context, config, slugName, vp, mode) {
  if (config.data !== 'har') return;
  const file = path.join(config.contractsDir, `${slugName}.${vp}.har`);
  const update = mode === 'update';
  if (!update && !fs.existsSync(file)) return;
  const hosts = (config.apiHosts ?? []).map((h) => reEsc(h.replace(/^https?:\/\//, '').replace(/\/+$/, '')));
  const origins = [reEsc(new URL(config.baseUrl).origin), ...hosts.map((h) => `https?://${h}`)].join('|');
  // Known page routes are documents, not data: keep them out of the HAR.
  const pages = ['', ...(config.pages ?? []).map((p) => reEsc(p.replace(/^\/+|\/+$/g, '')))].filter((p, i) => i === 0 || p);
  const re = new RegExp(`^(?:${origins})/(?!_next/|@vite/|node_modules/)(?!(?:${pages.join('|')})/?(?:[?#]|$))(?!.*\\.(?:${STATIC_EXT})(?:[?#]|$))`);
  fs.mkdirSync(config.contractsDir, { recursive: true });
  await context.routeFromHAR(file, { update, notFound: 'fallback', url: re, updateContent: 'embed', updateMode: 'minimal' });
  // Replay must never serve documents or static assets from the HAR.
  await context.route(re, (route) => ['fetch', 'xhr'].includes(route.request().resourceType()) ? route.fallback() : route.continue());
}

export async function collectControls(page) {
  const raws = await page.locator('html').evaluate(inPage, { mode: 'collect', selector: SELECTOR });
  const mine = async (loc, i) => {
    try { return (await loc.count()) === 1 && (await loc.getAttribute('data-cg-i', { timeout: 2000 })) === String(i); } catch { return false; }
  };
  for (const [i, r] of raws.entries()) {
    r.roleNameUnique = !!(r.role && r.name) && await mine(page.getByRole(r.role, { name: r.name, exact: true }), i);
    r.testIdUnique = !!r.testId && await mine(page.getByTestId(r.testId), i);
    r.idUnique = !!r.id && await mine(page.locator(`[id="${attrEsc(r.id)}"]`), i);
  }
  await page.evaluate(() => document.querySelectorAll('[data-cg-i]').forEach((e) => e.removeAttribute('data-cg-i')));
  return raws;
}

const countDialogs = (page) => page.evaluate(() => [...document.querySelectorAll('[role=dialog], dialog[open]')]
  .filter((d) => d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden').length);

export async function probeEffect(context, baseUrl, route, steps, control, opts = {}) {
  const fx = opts.effects ?? {};
  const role = control.hints?.role ?? control.locator?.role;
  const name = control.hints?.name ?? control.locator?.name ?? '';
  const pageUrl = new URL(route, baseUrl).href;
  const hrefEffect = (h) => (h != null && !/^(javascript:|#)/i.test(h.trim())) ? { kind: 'href', value: normalizeUrl(h.trim(), pageUrl) } : null;
  if (control.href !== undefined && hrefEffect(control.href)) return hrefEffect(control.href);
  if (INPUT_ROLES.has(role)) return { kind: 'skipped', why: 'input' };
  if (control.disabled) return { kind: 'skipped', why: 'disabled' };
  if (fx.safeOnly && fx.deny && new RegExp(fx.deny, 'i').test(name)) return { kind: 'skipped', why: 'deny' };
  if ((opts.probeIndex ?? 0) >= (fx.maxPerRoute ?? 40) && !(role === 'link' && control.href === undefined)) return { kind: 'skipped', why: 'max-per-route' };

  const { page } = await openState(context, baseUrl, route, steps, opts);
  try {
    const loc = locatorFor(page, control.locator).first();
    if (!(await loc.count())) return { kind: 'skipped', why: 'not-found' };
    if (control.href === undefined && role === 'link') {
      const e = hrefEffect(await loc.getAttribute('href'));
      if (e) return e;
    }
    await page.evaluate(() => {
      window.__cgM = 0;
      new MutationObserver((l) => { window.__cgM += l.length; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    await page.waitForTimeout(1000);
    const noisy = (await page.evaluate(() => window.__cgM)) > 0;
    await page.evaluate(() => { window.__cgM = 0; });
    const norm = (u) => normalizeUrl(u, baseUrl).replace(/#.*$/, '');
    const before = { url: norm(page.url()), dialogs: await countDialogs(page), expanded: await loc.getAttribute('aria-expanded') };
    let req = null;
    const onReq = (r) => {
      if (!req && (['fetch', 'xhr'].includes(r.resourceType()) || isMutating(r.method())))
        req = { kind: 'request', method: r.method(), url: normalizeUrl(r.url(), baseUrl) };
    };
    page.on('request', onReq);
    try { await loc.click({ timeout: opts.timeouts?.trial ?? 1500 }); }
    catch { page.off('request', onReq); return { kind: 'skipped', why: 'not-clickable' }; }
    await page.waitForTimeout(1000);
    page.off('request', onReq);
    if (req) return req;
    const now = norm(page.url());
    if (now !== before.url) return { kind: 'url', value: now };
    try {
      if ((await countDialogs(page)) > before.dialogs) return { kind: 'dom', change: 'dialog' };
      const exp = await loc.getAttribute('aria-expanded', { timeout: 1000 });
      if (before.expanded !== null && exp !== before.expanded) return { kind: 'dom', change: 'expanded' };
      if (!noisy && (await page.evaluate(() => window.__cgM)) > 0) return { kind: 'dom', change: 'mutation' };
    } catch { /* page navigated away or changed under us: treat as no observable effect */ }
    return { kind: 'none' };
  } finally {
    await page.close().catch(() => {});
  }
}

export async function checkControl(page, control, vp) {
  const weak = !!control.weak;
  const mk = (reason, detail) => ({
    vp, control: control.id, reason,
    role: control.hints?.role ?? control.locator.role ?? '', name: control.hints?.name ?? control.locator.name ?? '',
    ...(detail ? { detail } : {}), gating: !weak,
  });
  let loc = locatorFor(page, control.locator).first();
  if (!(await loc.count())) {
    const h = control.hints ?? {};
    const tries = [h.testId && { testId: h.testId }, h.id && { id: h.id }, h.css && { css: h.css }].filter(Boolean)
      .filter((t) => JSON.stringify(t) !== JSON.stringify(control.locator));
    for (const t of tries) {
      const l = locatorFor(page, t).first();
      if (!(await l.count())) continue;
      const info = await l.evaluate(inPage, { mode: 'name' }, { timeout: 5000 });
      // shortcut: a css hint can land on a sibling after DOM shifts; role must match to call it a rename.
      if (h.name && info.name !== h.name && (!t.css || info.role === h.role)) return mk('RENAMED', `now "${info.name}"`);
      break;
    }
    return mk('REMOVED');
  }
  const st = await loc.evaluate(inPage, { mode: 'state' }, { timeout: 5000 });
  if (st.hidden) return mk('HIDDEN');
  if (st.zero) return mk('ZERO_SIZE');
  if (st.disabled && !control.disabled) return mk('DISABLED');
  await loc.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
  const cover = await loc.evaluate(inPage, { mode: 'obscured' }, { timeout: 5000 });
  return cover ? mk('OBSCURED', `covered by ${cover}`) : null;
}

const newContext = (browser, config, vp) => browser.newContext({
  viewport: config.viewports[vp], baseURL: config.baseUrl, reducedMotion: 'reduce',
  storageState: config.auth?.storageState || undefined,
});
const fxViewport = (config) => Object.keys(config.viewports).includes('desktop') ? 'desktop' : Object.keys(config.viewports)[0];
const inBatches = async (jobs, n) => { for (let i = 0; i < jobs.length; i += n) await Promise.all(jobs.slice(i, i + n).map((j) => j())); };

function playwrightVersion() {
  try { return createRequire(import.meta.url)('@playwright/test/package.json').version; } catch { return 'unknown'; }
}

export async function capture(browser, config, target, opts = {}) {
  const { route, state, steps = [] } = target;
  const s = slug(route, state);
  const vps = Object.keys(config.viewports);
  const fxVp = fxViewport(config);
  const ariaByVp = {}, perVp = {}, errors = new Set(), effectByKey = new Map();
  let candidates = [];
  for (const vp of vps) {
    const context = await newContext(browser, config, vp);
    try {
      await installData(context, config, s, vp, 'update');
      await installNetworkGuard(context);
      const { page, pageErrors } = await openState(context, config.baseUrl, route, steps, config);
      const raws = await collectControls(page);
      ariaByVp[vp] = await page.locator('body').ariaSnapshot();
      pageErrors.forEach((e) => errors.add(e));
      await page.close();
      perVp[vp] = raws.map((raw) => ({ raw, ...chooseLocator(raw) }));
      if (vp !== fxVp) continue;
      candidates = stateCandidates(raws);
      let idx = 0;
      const jobs = perVp[vp].map(({ raw, locator, hints }) => {
        const control = { locator, hints, href: raw.href ?? null, disabled: raw.disabled };
        const clickable = !(raw.href != null && !/^(javascript:|#)/i.test(raw.href.trim())) && !INPUT_ROLES.has(raw.role);
        const probeIndex = clickable ? idx++ : 0;
        return async () => effectByKey.set(JSON.stringify(locator),
          await probeEffect(context, config.baseUrl, route, steps, control, { ...config, probeIndex }));
      });
      await inBatches(jobs, opts.probeBatch ?? 4);
    } finally {
      await context.close(); // flushes the HAR
    }
  }
  const controls = [], byKey = new Map(), taken = new Set();
  for (const vp of vps) for (const { raw, locator, weak, hints } of perVp[vp]) {
    const key = JSON.stringify(locator);
    let c = byKey.get(key);
    if (!c) {
      c = { id: controlId(raw, taken), locator, hints, ...(weak ? { weak: true } : {}), viewports: [],
        ...(raw.disabled ? { disabled: true } : {}), effect: effectByKey.get(key) ?? { kind: 'skipped', why: 'mobile-only' } };
      byKey.set(key, c);
      controls.push(c);
    }
    c.viewports.push(vp);
  }
  const weak = controls.filter((c) => c.weak);
  const warnings = [];
  if (weak.length) warnings.push(`${weak.length} control(s) on ${route}@${state} have no stable locator (weak): ${weak.slice(0, 3).map((c) => c.id).join(', ')}`);
  if (config.data === 'live') warnings.push('data is "live": checks may flake');
  const contract = { route, state, steps, playwright: playwrightVersion(), engine: '0.1.0', viewports: vps,
    pageErrors: [...errors].sort(), controls };
  return { contract, ariaByVp, candidates, warnings };
}

export async function check(browser, config, contract, ariaByVp, opts = {}) {
  const { route, state, steps } = contract;
  const s = slug(route, state);
  const fxVp = fxViewport(config);
  const regressions = [];
  const seenErr = new Set(contract.pageErrors ?? []);
  const known = new Set(contract.controls.map((c) => JSON.stringify(c.locator)));
  const fresh = new Set();
  const add = (vp, reason, c, detail, gating = true) => regressions.push({
    route, state, vp, control: c?.id ?? null, reason,
    role: c?.hints?.role ?? c?.locator?.role ?? '', name: c?.hints?.name ?? c?.locator?.name ?? 'page',
    ...(detail ? { detail } : {}), gating,
  });
  for (const vp of contract.viewports) {
    if (!config.viewports[vp]) continue;
    const context = await newContext(browser, config, vp);
    try {
      await installData(context, config, s, vp, 'check');
      await installNetworkGuard(context);
      let page, pageErrors;
      try { ({ page, pageErrors } = await openState(context, config.baseUrl, route, steps, config)); }
      catch (e) { add(vp, 'PAGE_ERROR', null, `navigation failed: ${String(e.message).split('\n')[0]}`); continue; }
      for (const e of pageErrors) if (!seenErr.has(e)) { seenErr.add(e); add(vp, 'PAGE_ERROR', null, e); }
      const failed = new Set();
      for (const c of contract.controls.filter((x) => x.viewports.includes(vp))) {
        const r = await checkControl(page, c, vp);
        if (r) { regressions.push({ route, state, ...r }); failed.add(c.id); }
      }
      if (ariaByVp?.[vp]) {
        try { await expect(page.locator('body')).toMatchAriaSnapshot(ariaByVp[vp], { timeout: 3000 }); }
        catch (e) {
          const lines = String(e.message).replace(/\u001b\[[0-9;]*m/g, '').split('\n');
          const diff = lines.filter((l) => /^\s*[-+] /.test(l));
          add(vp, 'ARIA_DIFF', null, (diff.length ? diff : lines.filter((l) => l.trim())).slice(0, 10).join('\n'), config.aria === 'gate');
        }
      }
      for (const raw of await collectControls(page)) {
        const key = JSON.stringify(chooseLocator(raw).locator);
        if (!known.has(key)) fresh.add(key);
      }
      if (vp !== fxVp) continue;
      const jobs = contract.controls
        .filter((c) => c.viewports.includes(vp) && !failed.has(c.id) && !['skipped', 'none'].includes(c.effect.kind))
        .map((c) => async () => {
          const control = { ...c };
          if (c.effect.kind === 'href') control.href = await locatorFor(page, c.locator).first().getAttribute('href', { timeout: 2000 }).catch(() => null);
          const actual = await probeEffect(context, config.baseUrl, route, steps, control, config);
          const d = compareEffect(c.effect, actual);
          if (d) add(vp, d.reason, c, d.detail, !c.weak);
        });
      await inBatches(jobs, opts.probeBatch ?? 4);
    } finally {
      await context.close();
    }
  }
  return { regressions, newControls: fresh.size };
}
