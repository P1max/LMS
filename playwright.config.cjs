const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL: process.env.E2E_ORIGIN,
    browserName: 'chromium',
    locale: 'ru-RU',
    timezoneId: 'Europe/Minsk',
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
