import { createEnv } from "@t3-oss/env-nextjs";
import { vercel } from "@t3-oss/env-nextjs/presets-zod";
import { z } from "zod";

import { blankAsUndefined, copilotLimitsEnv, llmEnv } from "@acme/api/llm-env";

// Vercel production only (not previews or local builds): a missing value there
// fails the build instead of a feature breaking silently in front of clients.
const isProductionDeploy = process.env.VERCEL_ENV === "production";
const inProduction = <T extends z.ZodTypeAny>(schema: T) =>
  isProductionDeploy ? schema : schema.optional();
// Any Vercel build (production or preview); Vercel sets VERCEL=1.
const onVercel = process.env.VERCEL === "1";
// Optional settings where a blank entry counts as unset, so a blank line in
// .env (copilot, Sentry) never stops a build that does not use them.
const optionalWhenBlank = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(blankAsUndefined, schema.optional());
const whatsAppCodeOn = process.env.WHATSAPP_BOOKING_CODE === "true";
const whatsAppCredential = whatsAppCodeOn
  ? inProduction(z.string().min(1))
  : z.string().min(1).optional();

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
    // Agenda copilot: opt-in; the API requires the key when the flag is on.
    LLM_API_KEY: optionalWhenBlank(llmEnv.shape.LLM_API_KEY),
    LLM_BASE_URL: optionalWhenBlank(llmEnv.shape.LLM_BASE_URL),
    LLM_MODEL: optionalWhenBlank(llmEnv.shape.LLM_MODEL),
    LLM_REASONING_EFFORT: optionalWhenBlank(llmEnv.shape.LLM_REASONING_EFFORT),
    LLM_MAX_OUTPUT_TOKENS: optionalWhenBlank(
      llmEnv.shape.LLM_MAX_OUTPUT_TOKENS,
    ),
    AGENDA_COPILOT_ENABLED: optionalWhenBlank(z.enum(["true", "false"])),
    // Copilot prices (USD per 1M tokens) and spend limits; blank = defaults.
    ...copilotLimitsEnv.shape,
    // Keys the client pseudonyms of copilot traces; unset = no traces stored.
    COPILOT_TRACE_SECRET: optionalWhenBlank(z.string().min(32)),
    VERCEL_DEPLOYMENT_ID: z.string().min(1).optional(),
    // "true" asks public clients for the WhatsApp code; unset or "false" = off.
    WHATSAPP_BOOKING_CODE: z.enum(["true", "false"]).optional(),
    WHATSAPP_PHONE_NUMBER_ID: whatsAppCredential,
    WHATSAPP_ACCESS_TOKEN: whatsAppCredential,
    POSTGRES_URL: z.string().url(),
    CLERK_SECRET_KEY: z.string().min(1),
    // Photo uploads (onboarding needs a photo). Required in production; elsewhere
    // signing fails with a clear message until they are set (see README).
    CLOUDINARY_CLOUD_NAME: inProduction(z.string().min(1)),
    CLOUDINARY_API_KEY: inProduction(z.string().min(1)),
    CLOUDINARY_API_SECRET: inProduction(z.string().min(1)),
    CLOUDINARY_FOLDER: z.string().min(1).default("dev"),
    // Web push to barbers. All three or none: without them push is off and
    // the profile page says so (see README, "Push notifications").
    VAPID_PUBLIC_KEY: z.string().min(1).optional(),
    VAPID_PRIVATE_KEY: z.string().min(1).optional(),
    VAPID_SUBJECT: z
      .string()
      .regex(/^(mailto:|https:\/\/)/)
      .optional(),
    // Vercel sends it as a bearer token to the cron routes; unset = they refuse
    // every call, so it is required in production (reminders would stop).
    CRON_SECRET: inProduction(z.string().min(16)),
    // The origin check trusts this deployment's own host. Vercel provides it
    // when "Automatically expose System Environment Variables" is on; a deploy
    // without it fails here instead of answering 403 to its own pages.
    VERCEL_URL: onVercel ? z.string().min(1) : z.string().optional(),
    // Clerk user of the demo barber (/demo, /probar); unset = the demo is off.
    DEMO_CLERK_USER_ID: z.string().min(1).optional(),
    // Clerk user ids allowed into /admin, comma separated; unset = nobody.
    // Read by `@acme/api` (`isAdminUser`); declared here so a deploy lists it.
    ADMIN_USER_IDS: z.string().optional(),
  },
  /**
   * Client-side variables (must be prefixed with `NEXT_PUBLIC_`).
   */
  client: {
    NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID: z.string().min(1).optional(),
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
    // Required in production: without it every tRPC POST fails the origin check (403).
    NEXT_PUBLIC_APP_URL: inProduction(z.string().url()),
    // Browser-visible Maps key and cloud-styled JavaScript map ID.
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: z.string().trim().min(1).optional(),
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: z.string().trim().optional(),
    // Public (not a secret): used to build photo delivery URLs in the browser.
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: inProduction(z.string().min(1)),
    // Error tracking (README, "Error tracking"); unset or blank = Sentry is off.
    NEXT_PUBLIC_SENTRY_DSN: optionalWhenBlank(z.string().url()),
    // Set by Vercel (production, preview); tags Sentry events.
    NEXT_PUBLIC_VERCEL_ENV: z.string().optional(),
    // WhatsApp (digits, `wa.me` form) of the access banner; unset = SITE.whatsapp.
    NEXT_PUBLIC_ACCESS_WHATSAPP: z.string().regex(/^\d+$/).optional(),
  },
  /**
   * Destructure client/shared variables so they are not tree-shaken away.
   */
  experimental__runtimeEnv: {
    NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID:
      process.env.NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID,
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY:
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID,
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME:
      process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
    NEXT_PUBLIC_ACCESS_WHATSAPP: process.env.NEXT_PUBLIC_ACCESS_WHATSAPP,
  },
  // CI builds run with placeholder values; `lint` must not need a real env.
  skipValidation:
    !!process.env.CI || process.env.npm_lifecycle_event === "lint",
});
