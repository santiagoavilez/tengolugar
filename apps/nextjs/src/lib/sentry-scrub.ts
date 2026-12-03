import type { ErrorEvent } from "@sentry/nextjs";

import { redactUrl } from "./analytics-url";
import { withoutQueryParams } from "./trpc-error-log";

const scrubText = (value: string) =>
  withoutQueryParams(value)
    .replace(/\/reserva\/[^/?#\s]+/g, "/reserva/[token]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/(?<!\d)\+?(?:\d[\s().-]?){8,15}(?!\d)/g, "[phone]");

const scrubBreadcrumbData = (
  data: Record<string, unknown>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(data)
      .filter(
        ([key]) =>
          !/(?:name|phone|email|token|cookie|authorization|body|input)/i.test(
            key,
          ),
      )
      .map(([key, value]) => [
        key,
        typeof value === "string" && key === "url"
          ? redactUrl(value)
          : scrubBreadcrumbValue(value),
      ]),
  );

const scrubBreadcrumbValue = (value: unknown): unknown => {
  if (typeof value === "string") return scrubText(value);
  if (Array.isArray(value)) return value.map(scrubBreadcrumbValue);
  if (value && typeof value === "object")
    return scrubBreadcrumbData(value as Record<string, unknown>);
  return value;
};

/**
 * Last stop before an event leaves for Sentry. A failed Drizzle query carries
 * its params (client phones, names) in the message; a tRPC request carries its
 * input in the query string or body; headers carry the client's IP and session
 * cookie; console breadcrumbs copy raw log text. Keep useful route context but
 * remove query data and booking-link bearer tokens.
 */
export const scrubSentryEvent = (event: ErrorEvent): ErrorEvent => {
  if (event.message) event.message = scrubText(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.request)
    event.request = {
      url: event.request.url ? redactUrl(event.request.url) : undefined,
    };
  if (event.user) event.user = {};
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .filter((breadcrumb) => breadcrumb.category !== "console")
      .map((breadcrumb) => ({
        ...breadcrumb,
        message: breadcrumb.message ? scrubText(breadcrumb.message) : undefined,
        data: breadcrumb.data
          ? scrubBreadcrumbData(breadcrumb.data)
          : undefined,
      }));
  }
  return event;
};
