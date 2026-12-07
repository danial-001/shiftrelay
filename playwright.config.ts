import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env.CI;
const py = process.platform === 'win32' ? '.venv/Scripts/python' : 'python';

export default defineConfig({
  testDir: 'e2e',
  // The hosted smoke test checks Vercel's security headers, so it only runs when BASE_URL points at a deployment.
  testIgnore: process.env.BASE_URL ? [] : ['**/smoke.spec.ts'],
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: CI ? 2 : 2,
  retries: CI ? 1 : 0,
  reporter: CI ? [['html', { open: 'never' }], ['list']] : 'list',
  use: { baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:3292', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    // Firefox crashes on the author's Windows PC; it runs in CI only.
    ...(CI ? [{ name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } }] : []),
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : [
        {
          command: `${py} server/manage.py runserver 127.0.0.1:8291 --noreload`,
          url: 'http://127.0.0.1:8291/api/health',
          reuseExistingServer: !CI,
          timeout: 120_000,
        },
        {
          command: 'npm run build && npm run preview',
          url: 'http://127.0.0.1:3292',
          reuseExistingServer: !CI,
          timeout: 240_000,
        },
      ],
});
