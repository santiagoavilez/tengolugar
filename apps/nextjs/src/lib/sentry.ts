import { env } from "~/env";
import { scrubSentryEvent } from "./sentry-scrub";

/** Shared by the server, edge and browser inits. Without a DSN Sentry stays off. */
export const sentryOptions = {
  dsn: env.NEXT_PUBLIC_SENTRY_DSN,
  environment: env.NEXT_PUBLIC_VERCEL_ENV ?? "development",
  sendDefaultPii: false,
  beforeSend: scrubSentryEvent,
};
