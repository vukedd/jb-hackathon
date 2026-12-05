import { defineConfig, devices } from '@playwright/test';

/**
 * E2E (plan §3.13). Two servers:
 *  - dev  (port 4200): `ng serve` with the built-in mock backend. Happy path + timeout.
 *  - prod (port 4300): production build with the service worker, served by e2e/serve.mjs.
 *    The test itself plays the API server (page/context.route), so it can count submissions.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 180_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'dev', testMatch: /(happy-path|timeout)\.spec\.ts/, use: { baseURL: 'http://localhost:4200' } },
    { name: 'prod', testMatch: /offline\.spec\.ts/, use: { baseURL: 'http://localhost:4300' } },
  ],
  webServer: [
    {
      command: 'npx ng serve --port 4200',
      url: 'http://localhost:4200',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'npx ng build && node e2e/serve.mjs 4300',
      url: 'http://localhost:4300',
      reuseExistingServer: true,
      timeout: 300_000,
    },
  ],
});
