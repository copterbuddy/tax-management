import fs from 'node:fs';
import path from 'node:path';
import { chromium, defineConfig } from '@playwright/test';

function resolveChromiumExecutable(): string | undefined {
  const defaultPath = chromium.executablePath();
  if (fs.existsSync(defaultPath)) return undefined;

  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    '/opt/ms-playwright',
    path.join(process.env.HOME ?? '', '.cache', 'ms-playwright'),
  ].filter((p): p is string => Boolean(p));

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const entries = fs.readdirSync(root).sort().reverse();
    for (const entry of entries) {
      const headlessShell = path.join(
        root,
        entry,
        'chrome-headless-shell-linux64',
        'chrome-headless-shell',
      );
      if (entry.startsWith('chromium_headless_shell-') && fs.existsSync(headlessShell)) {
        return headlessShell;
      }
      const fullChrome = path.join(root, entry, 'chrome-linux64', 'chrome');
      if (entry.startsWith('chromium-') && fs.existsSync(fullChrome)) {
        return fullChrome;
      }
    }
  }

  return undefined;
}

const fallbackExecutable = resolveChromiumExecutable();
const launchOptions = fallbackExecutable ? { executablePath: fallbackExecutable } : undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : 'html',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
    ...(launchOptions ? { launchOptions } : {}),
  },
  projects: [
    {
      name: 'desktop',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'tablet',
      use: {
        browserName: 'chromium',
        viewport: { width: 768, height: 1024 },
        hasTouch: true,
      },
    },
    {
      name: 'mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
