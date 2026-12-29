import { defineConfig } from '@playwright/test';

// Browser checks on the built app (npm run build first): an iPhone-sized screen in dark and in
// light mode, and a computer screen. GitHub is never contacted: tests answer its API themselves.
// Nor is TVmaze: the browser can't find it (a call a test doesn't answer fails, as when offline).
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    // The service worker would cache between tests; it's checked by hand on a phone.
    serviceWorkers: 'block',
    trace: 'off',
    launchOptions: { args: ['--host-resolver-rules=MAP api.tvmaze.com ~NOTFOUND'] },
  },
  projects: [
    {
      name: 'phone-dark',
      use: { viewport: { width: 393, height: 852 }, colorScheme: 'dark', isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
    },
    {
      name: 'phone-light',
      use: { viewport: { width: 393, height: 852 }, colorScheme: 'light', isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
    },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' } },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
