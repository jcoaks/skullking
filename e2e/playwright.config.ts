import { defineConfig } from '@playwright/test';

const PORT = 8799;

export default defineConfig({
  testDir: './tests',
  timeout: 360_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    viewport: { width: 1280, height: 900 },
  },
  // Builds the web app and starts the Worker (with its Durable Objects) locally.
  webServer: {
    command: `pnpm --filter @skullking/web build && pnpm --filter @skullking/server exec wrangler dev --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    cwd: '..',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
