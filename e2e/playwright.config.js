import { defineConfig, devices } from '@playwright/test';

const BASE_URL = 'http://localhost:5173';

// One worker and no parallel files: the specs share one seeded database and some of them build on
// the flag an earlier one created, in the order a person would do these things.
export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: './playwright-report' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Motion is not under test here, and animations make "is it visible yet" slower to settle.
    reducedMotion: 'reduce',
  },
  // Runs the installed Google Chrome by default. Set E2E_BROWSER_CHANNEL=msedge, or =chromium for the browser
  // that 'npx playwright install chromium' downloads. The default is Chrome because a policy blocks
  // downloaded executables on some managed Windows machines, where Playwright's own Chromium cannot start.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: process.env.E2E_BROWSER_CHANNEL ?? 'chrome' },
    },
  ],
  webServer: {
    command: 'node support/stack.js',
    url: BASE_URL,
    // A dev server that is already running might point at a real database: never test against it.
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
