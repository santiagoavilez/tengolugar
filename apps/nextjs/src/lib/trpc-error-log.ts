import type { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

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
    message: error.message.replace(/\nparams:[\s\S]*$/, ""),
    pgCode: typeof dbError?.code === "string" ? dbError.code : undefined,
  };
};
