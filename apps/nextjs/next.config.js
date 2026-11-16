import { fileURLToPath } from "url";
import { withSentryConfig } from "@sentry/nextjs/config";
import createJiti from "jiti";

// Import env files to validate at build time. Use jiti so we can load .ts files in here.
const jiti = createJiti(fileURLToPath(import.meta.url));
jiti("./src/env");
/** @type {typeof import("./src/lib/security-headers")} */
const { securityHeaders } = jiti("./src/lib/security-headers");

/** @type {import("next").NextConfig} */
const nextConfig = {
  /** Enables hot reloading for local packages without a build step */
  transpilePackages: ["@acme/api", "@acme/db", "@acme/ui"],

  /** We already do linting and typechecking as separate tasks in CI */
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },

  /** The dev-only "N" button sits bottom-left by default, over the agenda's bottom tab bar. */
  devIndicators: { position: "top-left" },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders({
          clerkPublishableKey:
            process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "",
          sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
          dev: process.env.NODE_ENV !== "production",
        }),
      },
      {
        // The service worker must never be served stale.
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },
};

// Uploads source maps when SENTRY_AUTH_TOKEN is set (Vercel build); without it
// the build only skips the upload.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
});
