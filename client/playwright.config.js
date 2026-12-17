import { defineConfig } from '@playwright/test';

// End-to-end tests: the real app in a real browser, against a fake in-memory backend
// (tests/e2e/fake-backend.js) — they never touch the real Supabase database.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'ar-EG',
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
    // CHROME_PATH lets you use an installed Chrome instead of `npx playwright install chromium`
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
