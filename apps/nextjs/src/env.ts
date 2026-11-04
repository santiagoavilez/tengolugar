import { createEnv } from "@t3-oss/env-nextjs";
import { vercel } from "@t3-oss/env-nextjs/presets-zod";
import { z } from "zod";

export const env = createEnv({
  extends: [vercel()],
  shared: {
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
  },
  /**
   * Server-side variables. The app fails to build when one is invalid, so a
   * misconfigured deployment is caught before it serves traffic.
   */
  server: {
    POSTGRES_URL: z.string().url(),
    CLERK_SECRET_KEY: z.string().min(1),
  },
  /**
   * Client-side variables (must be prefixed with `NEXT_PUBLIC_`).
   */
  client: {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
    NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  },
  /**
   * Destructure client/shared variables so they are not tree-shaken away.
   */
  experimental__runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
  // CI builds run with placeholder values; `lint` must not need a real env.
  skipValidation:
    !!process.env.CI || process.env.npm_lifecycle_event === "lint",
});
