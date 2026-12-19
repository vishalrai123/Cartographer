#!/usr/bin/env node
// Cartographer CLI: install the plugin into Claude Code or Antigravity, or run its scripts from any agent or CI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isMain } from '../scripts/lib/main.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = ['.claude-plugin', '.antigravity-plugin', 'hooks', 'hooks.json', 'scripts', 'skills', 'templates', 'package.json', 'README.md', 'LICENSE'];
const SCRIPTS = { setup: 'setup.mjs', run: 'run.mjs', scope: 'scope.mjs' };
const USAGE = `usage: cartographer <command>
  install claude        install the Claude Code plugin from the GitHub marketplace
  install antigravity   install the Antigravity plugin into ~/.gemini/config/plugins/cartographer
  setup [--root dir]    scaffold Cartographer in a web project
  run [flags]           check or re-baseline contracts, e.g. run --mode check --files src/Header.tsx
  scope [flags]         list routes (--list-routes) or the routes that edited files reach`;

export function installAntigravity(home = os.homedir()) {
  const dest = path.join(home, '.gemini', 'config', 'plugins', 'cartographer');
  if (fs.existsSync(path.join(dest, '.git'))) return { error: `${dest} is a git clone; update it with git pull` };
  fs.rmSync(dest, { recursive: true, force: true });
  for (const f of PLUGIN) if (fs.existsSync(path.join(ROOT, f))) fs.cpSync(path.join(ROOT, f), path.join(dest, f), { recursive: true });
  return { dest };
}

function main([cmd, ...rest]) {
  if (cmd === 'install' && rest[0] === 'claude') {
    return spawnSync('claude', ['plugin', 'install', 'cartographer', '--marketplace', 'vishalrai123/Cartographer'], { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1;
  }
  if (cmd === 'install' && rest[0] === 'antigravity') {
    const r = installAntigravity();
    console.log(r.error ?? `Installed to ${r.dest}. Restart Antigravity, then ask the agent to use the map skill.`);
    return r.error ? 1 : 0;
  }
  if (SCRIPTS[cmd]) return spawnSync(process.execPath, [path.join(ROOT, 'scripts', SCRIPTS[cmd]), ...rest], { stdio: 'inherit' }).status ?? 1;
  console.log(USAGE);
  return cmd && !['help', '--help', '-h'].includes(cmd) ? 2 : 0;
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
