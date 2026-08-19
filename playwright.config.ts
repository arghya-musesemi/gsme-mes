import { defineConfig, devices } from "@playwright/test"

// Browser gate for M5. Runs against the app's normal env resolution
// (lib/server/env.ts: MES_DATABASE_URL -> TEST_DATABASE_URL -> DATABASE_URL),
// which already picks TEST_DATABASE_URL over the production DATABASE_URL in
// .env.local. reuseExistingServer lets this run against a dev server the
// developer already has open, or start its own for CI.
export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  timeout: 30_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 60_000,
      },
})
