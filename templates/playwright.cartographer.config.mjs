// cartographer-engine 0.1.0
import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync('cartographer.config.json', 'utf8')); } catch { /* defaults */ }
const baseUrl = cfg.baseUrl ?? 'http://localhost:3000';

export default defineConfig({
  testDir: cfg.testDir ?? 'tests/cartographer',
  testMatch: 'cartographer.contracts.mjs',
  fullyParallel: true,
  timeout: 180000,
  reporter: 'line',
  outputDir: '.cartographer/test-results',
  use: { baseURL: baseUrl, storageState: cfg.auth?.storageState || undefined },
  webServer: cfg.devCommand
    ? { command: cfg.devCommand, url: baseUrl, reuseExistingServer: true, timeout: 120000, env: cfg.env }
    : undefined,
});
