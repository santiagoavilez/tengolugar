/**
 * Vercel calls cron routes with `Authorization: Bearer <CRON_SECRET>`.
 * Without a configured secret every call is refused (fail closed).
 */
export const isCronAuthorized = (
  authorization: string | null,
  secret: string | undefined,
) => !!secret && authorization === `Bearer ${secret}`;
