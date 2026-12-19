// cartographer-engine 0.1.0
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@playwright/test';
import { capture, check, slug } from './engine/browser.mjs';
import { mergeIds } from './engine/contract.mjs';
import { formatFailure } from './engine/classify.mjs';

const DEFAULTS = {
  baseUrl: 'http://localhost:3000',
  viewports: { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } },
  data: 'har', apiHosts: [], aria: 'warn', auth: { storageState: null },
  effects: { maxPerRoute: 40, deny: 'delete|remove|pay|purchase|logout|log out|sign out', safeOnly: false },
  timeouts: { settle: 10000, trial: 1500 }, pages: [], states: {},
};
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const user = readJson(path.join(process.cwd(), 'cartographer.config.json')) ?? {};
const here = path.dirname(fileURLToPath(import.meta.url));
const config = {
  ...DEFAULTS, ...user,
  viewports: user.viewports ?? DEFAULTS.viewports,
  auth: { ...DEFAULTS.auth, ...user.auth },
  effects: { ...DEFAULTS.effects, ...user.effects },
  timeouts: { ...DEFAULTS.timeouts, ...user.timeouts },
  contractsDir: path.join(here, 'contracts'),
};
const update = process.env.CARTOGRAPHER_UPDATE === '1';
const targets = process.env.CARTOGRAPHER_TARGETS ? JSON.parse(process.env.CARTOGRAPHER_TARGETS) : null;
const wanted = (route, state) => !targets || targets.some((t) => t.route === route && (t.state ?? 'default') === state);
const resultsDir = path.resolve(process.env.CARTOGRAPHER_RESULTS_DIR ?? '.cartographer/results');

function writeResult(s, mode, route, state, r) {
  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, `${s}.json`), JSON.stringify({
    route, state, mode, regressions: [], newControls: 0, candidates: [], warnings: [], ...r,
  }, null, 2));
}
const countEffects = (c) => c.controls.filter((x) => !['skipped', 'none'].includes(x.effect.kind)).length;

if (update) {
  const list = targets
    ? targets.map((t) => ({ route: t.route, state: t.state ?? 'default' }))
    : config.pages.flatMap((route) => ['default', ...(config.states[route] ?? []).map((st) => st.name)].map((state) => ({ route, state })));
  for (const { route, state } of list) {
    test(`${route}@${state}`, async ({ browser }) => {
      const s = slug(route, state);
      const file = path.join(config.contractsDir, `${s}.json`);
      const old = readJson(file);
      const steps = state === 'default' ? [] : (config.states[route] ?? []).find((x) => x.name === state)?.steps ?? old?.steps ?? [];
      const out = await capture(browser, config, { route, state, steps });
      const contract = mergeIds(old, out.contract);
      fs.mkdirSync(config.contractsDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(contract, null, 2) + '\n');
      for (const [vp, yaml] of Object.entries(out.ariaByVp)) fs.writeFileSync(path.join(config.contractsDir, `${s}.${vp}.aria.yml`), yaml + '\n');
      writeResult(s, 'update', route, state, { controls: contract.controls.length, effects: countEffects(contract), candidates: out.candidates, warnings: out.warnings });
    });
  }
} else {
  const files = fs.existsSync(config.contractsDir) ? fs.readdirSync(config.contractsDir).filter((f) => f.endsWith('.json')).sort() : [];
  for (const f of files) {
    const contract = readJson(path.join(config.contractsDir, f));
    if (!contract || !wanted(contract.route, contract.state)) continue;
    test(`${contract.route}@${contract.state}`, async ({ browser }) => {
      const s = slug(contract.route, contract.state);
      const ariaByVp = {};
      for (const vp of contract.viewports) {
        const a = path.join(config.contractsDir, `${s}.${vp}.aria.yml`);
        if (fs.existsSync(a)) ariaByVp[vp] = fs.readFileSync(a, 'utf8');
      }
      const out = await check(browser, config, contract, ariaByVp);
      writeResult(s, 'check', contract.route, contract.state, { regressions: out.regressions, newControls: out.newControls, warnings: out.warnings, controls: contract.controls.length, effects: countEffects(contract) });
      const gating = out.regressions.filter((r) => r.gating !== false);
      if (gating.length) throw new Error(formatFailure(gating));
    });
  }
}
