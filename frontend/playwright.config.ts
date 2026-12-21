import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a running stack (Next.js on :3000 forwarding /api/v1 to Django).
 *   E2E_BASE_URL       default http://localhost:3000
 *   E2E_ADMIN_USER     default admin
 *   E2E_ADMIN_PASSWORD default admin12345   (the local/CI test account, never a real one)
 *   PW_CHROMIUM_PATH   optional: use an installed Chrome instead of Playwright's download
 */
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // tests share one database and the API's rate limits
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: { executablePath },
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      testIgnore: /mobile\.spec\.ts/,
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], launchOptions: { executablePath } },
      testMatch: /mobile\.spec\.ts/,
    },
  ],
});
