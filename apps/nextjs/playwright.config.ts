import path from "path";
import { fileURLToPath } from "url";
import { defineConfig, devices } from "@playwright/test";

import { BASE_URL, E2E_DATABASE_URL, E2E_PORT } from "./e2e/test-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Clerk keys come from the root .env, loaded by `pnpm with-env` in the
// test:e2e scripts (dotenv never overrides existing vars). POSTGRES_URL is
// forced to the e2e database so the .env URL (Supabase) is never used; the
// dev server child inherits it.
process.env.POSTGRES_URL = E2E_DATABASE_URL;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  // Specs share one e2e user and DB: run them in series.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["html", { open: "never" }], ["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm exec next dev --turbopack -p ${E2E_PORT}`,
    cwd: __dirname,
    url: BASE_URL,
    // Only ever reuses a server on the dedicated e2e port.
    reuseExistingServer: true,
    timeout: 120_000,
    env: { POSTGRES_URL: E2E_DATABASE_URL },
  },
});
