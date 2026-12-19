// cartographer-engine 0.1.0
/**
 * @typedef {{role:string,name:string}|{testId:string}|{id:string}|{css:string}} LocatorSpec
 * @typedef {{kind:'href',value:string}|{kind:'request',method:string,url:string}|{kind:'url',value:string}|
 *   {kind:'dom',change:'dialog'|'expanded'|'mutation'}|{kind:'none'}|{kind:'skipped',why:string}} Effect
 * @typedef {{id:string,locator:LocatorSpec,hints:{testId?:string,id?:string,css?:string,role?:string,name?:string},
 *   weak?:true,viewports:string[],disabled?:true,effect:Effect}} Control
 * @typedef {{route:string,state:string,steps:any[],playwright:string,engine:'0.1.0',viewports:string[],
 *   pageErrors:string[],controls:Control[]}} Contract
 * Collector output:
 * @typedef {{tag:string,role:string,name:string,testId?:string,id?:string,css:string,href?:string,disabled:boolean,
 *   ariaExpanded?:'true'|'false'|null,ariaHaspopup?:string|null,ariaControls?:string|null,controlsDialog?:boolean,
 *   roleNameUnique:boolean,testIdUnique:boolean,idUnique:boolean}} RawControl
 */

const kebab = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

function dedupe(base, taken) {
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

export function controlId(raw, taken) {
  return dedupe(kebab(raw.name) || kebab(raw.testId) || kebab(raw.id) || 'control', taken);
}

export function chooseLocator(raw) {
  const hints = { css: raw.css };
  for (const k of ['testId', 'id', 'role', 'name']) if (raw[k]) hints[k] = raw[k];
  let locator, weak = false;
  if (raw.roleNameUnique && raw.role && raw.name) locator = { role: raw.role, name: raw.name };
  else if (raw.testIdUnique && raw.testId) locator = { testId: raw.testId };
  else if (raw.idUnique && raw.id) locator = { id: raw.id };
  else { locator = { css: raw.css }; weak = true; }
  return { locator, weak, hints };
}

export function mergeIds(old, fresh) {
  if (!old) return fresh;
  const taken = new Set();
  const kept = fresh.controls.map((c) => {
    const o = old.controls.find((x) => JSON.stringify(x.locator) === JSON.stringify(c.locator));
    if (o) taken.add(o.id);
    return o?.id;
  });
  return { ...fresh, controls: fresh.controls.map((c, i) => ({ ...c, id: kept[i] ?? dedupe(c.id, taken) })) };
}

export function normalizeUrl(u, baseUrl) {
  try {
    const url = new URL(u, baseUrl);
    if (url.origin === new URL(baseUrl).origin) return url.pathname + url.search;
    url.hash = '';
    return url.href;
  } catch {
    return u;
  }
}
