import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: { baseURL: 'http://localhost:1420', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 840 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 840 } } },
  ],
  webServer: { command: 'npm run dev', url: 'http://localhost:1420', reuseExistingServer: !process.env.CI },
});
