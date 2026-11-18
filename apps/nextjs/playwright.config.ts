import path from "path";
import { fileURLToPath } from "url";
import { defineConfig, devices } from "@playwright/test";

import {
  BASE_URL,
  E2E_CRON_SECRET,
  E2E_DATABASE_URL,
  E2E_PORT,
} from "./e2e/test-config";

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
    env: {
      POSTGRES_URL: E2E_DATABASE_URL,
      // The link preview shows this host; .env points it at the dev port.
      NEXT_PUBLIC_APP_URL: BASE_URL,
      // The cron route refuses every call without it.
      CRON_SECRET: E2E_CRON_SECRET,
      // No real Google Maps in e2e (billing, referer limits): without a map ID
      // the public page shows only the address and directions link.
      NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: "",
      // Signing is a local HMAC (no network): dummy values are enough because
      // the browser-side Cloudinary calls are stubbed in the specs.
      CLOUDINARY_CLOUD_NAME: "e2e-cloud",
      CLOUDINARY_API_KEY: "e2e-key",
      CLOUDINARY_API_SECRET: "e2e-secret",
      CLOUDINARY_FOLDER: "e2e",
      NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "e2e-cloud",
      // A .env with the code on (and real Meta credentials) would make onboarding,
      // profile and waitlist wait for a paid WhatsApp code. Booking specs seed a
      // phone proof instead; the code step itself is covered by unit tests.
      WHATSAPP_BOOKING_CODE: "false",
    },
  },
});
