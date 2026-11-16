import type { ErrorEvent } from "@sentry/nextjs";

import { withoutQueryParams } from "./trpc-error-log";

/**
 * Last stop before an event leaves for Sentry. A failed Drizzle query carries
 * its params (client phones, names) in the message; a tRPC request carries its
 * input in the query string or body; headers carry the client's IP and session
 * cookie; console breadcrumbs copy raw log text. Only the request URL,
 * without its query, is kept.
 */
export const scrubSentryEvent = (event: ErrorEvent): ErrorEvent => {
  if (event.message) event.message = withoutQueryParams(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = withoutQueryParams(exception.value);
  }
  if (event.request) event.request = { url: event.request.url?.split("?")[0] };
  if (event.user) event.user = {};
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.filter(
      (breadcrumb) => breadcrumb.category !== "console",
    );
  }
  return event;
};
