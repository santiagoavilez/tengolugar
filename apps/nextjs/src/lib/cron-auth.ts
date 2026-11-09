import { timingSafeEqual } from "node:crypto";

/**
 * Vercel calls cron routes with `Authorization: Bearer <CRON_SECRET>`.
 * Without a configured secret every call is refused (fail closed) and says so
 * in the logs: otherwise clients would see their reminder on while none goes
 * out. The comparison is constant-time.
 */
export const isCronAuthorized = (
  authorization: string | null,
  secret: string | undefined,
  warn: (message: string) => void = (message) => console.error(message),
) => {
  if (!secret) {
    warn("cron: CRON_SECRET is not set, refusing the call (nothing is sent)");
    return false;
  }
  const got = Buffer.from(authorization ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return got.length === wanted.length && timingSafeEqual(got, wanted);
};
