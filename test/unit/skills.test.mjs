import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

for (const name of ['map', 'guard']) {
  test(`skill ${name}`, () => {
    const text = fs.readFileSync(path.join(root, 'skills', name, 'SKILL.md'), 'utf8');
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    assert.ok(m, 'frontmatter');
    const [, fm, body] = m;
    assert.match(fm, new RegExp(`^name: ${name}$`, 'm'));
    const desc = fm.match(/^description: (.+)$/m)?.[1];
    assert.ok(desc && desc.length < 1024 && /^"?Use when/.test(desc), 'description says when to use');
    assert.ok(!/^triggers:/m.test(fm), 'no triggers key');
    // every script.mjs + --flag on the same line must exist in that script's source
    for (const [cmd, script] of [...body.matchAll(/scripts\/(\w+)\.mjs[^`]*/g)].map((x) => [x[0], x[1]])) {
      const src = fs.readFileSync(path.join(root, 'scripts', `${script}.mjs`), 'utf8');
      for (const [flag] of cmd.matchAll(/--[a-z][a-z-]*/g)) {
        const k = flag.slice(2); // parseArgs options are declared without dashes
        assert.ok(src.includes(flag) || new RegExp(`['\\s]${k}['\\s]*:`).test(src), `${flag} missing from ${script}.mjs`);
      }
    }
  });
}
