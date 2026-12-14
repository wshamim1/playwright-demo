import { defineConfig, devices } from '@playwright/test';

import { ADMIN_STATE } from './tests/auth-state';

const PORT = 3100;

export default defineConfig({
  testDir: './tests',
  // Every test resets the shared SQLite database, so tests run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    // Logs in once and saves cookies so other tests start already signed in.
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: ADMIN_STATE },
      dependencies: ['setup'],
    },
    // Uncomment to run the suite cross-browser (run `npx playwright install` first):
    // { name: 'firefox', use: { ...devices['Desktop Firefox'], storageState: ADMIN_STATE }, dependencies: ['setup'] },
    // { name: 'webkit', use: { ...devices['Desktop Safari'], storageState: ADMIN_STATE }, dependencies: ['setup'] },
  ],

  // Starts the app on a separate test database before the tests run.
  webServer: {
    command: 'node --disable-warning=ExperimentalWarning server/index.js',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT), DB_PATH: 'data/test.db', ENABLE_TEST_ROUTES: '1' },
  },
});
