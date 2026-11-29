import { defineConfig, devices } from "@playwright/test";

// Runs in CI (GitHub Actions) against the production build, in WebKit at iPhone size,
// with the database answered from tests/fixtures so results never depend on live data.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:4173", trace: "retain-on-failure" },
  projects: [{ name: "iPhone", use: { ...devices["iPhone 15"] } }],
  webServer: { command: "pnpm preview --port 4173 --strictPort", url: "http://localhost:4173", reuseExistingServer: !process.env.CI },
});
