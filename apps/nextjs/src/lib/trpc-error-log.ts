import type { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

/** Cuts the `params:` a failed Drizzle query appends to its message. */
export const withoutQueryParams = (message: string) =>
  message.replace(/\nparams:[\s\S]*$/, "");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Error tracking tags of a failed tRPC call: opaque ids only, so the failing
 * booking can be looked up in the database without sending client data out.
 * `booking.*` procedures take the booking as `id`; public ones take a token,
 * which is a secret and never becomes a tag.
 */
export const trpcErrorTags = (
  path: string | undefined,
  input: unknown,
  errorTags: Record<string, string> | undefined,
) => {
  const tags: Record<string, string> = { ...errorTags };
  if (path) tags.trpcPath = path;
  const id = (input as { id?: unknown } | null | undefined)?.id;
  if (path?.startsWith("booking.") && typeof id === "string" && UUID.test(id))
    tags.bookingId = id;
  return tags;
};

/**
 * What a failed tRPC call writes to the server log. Expected client errors
 * (4xx: validation, not found, conflict...) are not logged. A failed Drizzle
 * query puts its params (client phones, names) in the message, so they are cut.
 */
export const trpcErrorLog = (error: TRPCError, path: string | undefined) => {
  if (getHTTPStatusCodeFromError(error) < 500) return null;
  const dbError = error.cause?.cause as { code?: unknown } | undefined;
  return {
    path,
    code: error.code,
    message: withoutQueryParams(error.message),
    pgCode: typeof dbError?.code === "string" ? dbError.code : undefined,
  };
};
