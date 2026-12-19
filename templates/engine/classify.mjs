// cartographer-engine 0.1.0
import { chooseLocator } from './contract.mjs';

const key = (e) => e.kind === 'request' ? `${e.method} ${e.url}` : e.kind === 'dom' ? e.change : e.value;
const show = (e) => `${e.kind} ${key(e)}`;

export function compareEffect(expected, actual) {
  if (expected.kind === 'skipped' || expected.kind === 'none' || actual.kind === 'skipped') return null;
  if (actual.kind === 'none') return { reason: 'EFFECT_LOST', detail: `expected ${show(expected)}, got none` };
  if (expected.kind !== actual.kind || key(expected) !== key(actual))
    return { reason: 'EFFECT_CHANGED', detail: `expected ${show(expected)}, got ${show(actual)}` };
  return null;
}

export function stateCandidates(controls) {
  const out = [];
  for (const raw of controls) {
    const popup = raw.ariaHaspopup && raw.ariaHaspopup !== 'false';
    const kind = raw.role === 'tab' ? 'tab'
      : raw.controlsDialog || (raw.ariaHaspopup === 'dialog' && /open|show|more|settings/i.test(raw.name)) ? 'dialog'
      : popup || raw.ariaExpanded != null ? 'menu' : null;
    // The selected tab is the current view, not a new state.
    if (kind === 'tab' && raw.ariaSelected === 'true') continue;
    if (kind) out.push({ kind, locator: chooseLocator(raw).locator, name: raw.name });
  }
  return out;
}

export function formatFailure(regressions) {
  if (!regressions.length) return '';
  const { route, state } = regressions[0];
  return [`Cartographer found ${regressions.length} regression(s) on ${route}@${state}:`,
    ...regressions.map((r) => [r.vp, r.reason, r.role, `"${r.name}"`].filter(Boolean).join(' ') + (r.detail ? ` — ${r.detail}` : ''))].join('\n');
}
