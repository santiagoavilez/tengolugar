import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "~/lib/sentry";

export function register() {
  Sentry.init(sentryOptions);
}

// Errors thrown by server components, route handlers and middleware.
export const onRequestError = Sentry.captureRequestError;
