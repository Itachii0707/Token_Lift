import { defineConfig, devices } from '@playwright/test';

/**
 * Browser smoke tests against the production build.
 * CI builds first (`npm run build`), then runs `npx playwright test` from apps/web.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? 'list' : 'line',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run start -- -p 3100',
        url: 'http://127.0.0.1:3100',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        // Production boot validation (instrumentation) requires these; test-only values.
        env: {
          AUTH_SECRET: 'e2e-test-secret-not-for-production-0123456789',
          TOKENLIFT_DATA_DIR: './.e2e-data',
        },
      },
});
