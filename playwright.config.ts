import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the production build (vite preview).
 * Uses the Microsoft Edge already installed on Windows (`channel: 'msedge'`).
 * On another system set PW_CHANNEL=chrome, or run `npx playwright install chromium`
 * and set PW_CHANNEL=chromium.
 */
const channel = process.env.PW_CHANNEL ?? 'msedge';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/',
    ...(channel === 'chromium' ? {} : { channel }),
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
