import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against the REAL Go server (`npm run e2e:api`, needs Go installed).
 * The server serves the production build itself (STATIC_DIR), like the booth: one origin, no mock.
 * The database is in memory, so every run starts empty.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /real-backend\.spec\.ts/,
  timeout: 180_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    baseURL: 'http://localhost:8080',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npx ng build && cd ../backend && go run ./cmd/jetbrillion serve',
    url: 'http://localhost:8080/healthz',
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      PORT: '8080',
      CONTENT_DIR: '../content',
      DB_DSN: 'file:jetbrillion-e2e?mode=memory&cache=shared',
      DEVICE_KEYS: 'e2e-tablet',
      STATIC_DIR: '../frontend/dist/frontend/browser',
      CORS_ORIGIN: '',
      USERNAME_BLOCKLIST: '../contract/username_blocklist.json',
    },
  },
});
