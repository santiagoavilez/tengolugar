import { expireWaitlist, purgeRateLimits, sendDueReminders } from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";

/**
 * Daily at 10:00 Argentina (vercel.json): push the client's reminder of every
 * booking tomorrow (clients without push are left to the barber's WhatsApp
 * list), close the waitlist entries whose day has passed, and drop the abuse
 * counters older than a day.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });
  const rateLimitsPurged = await purgeRateLimits().catch((error: unknown) => {
    console.error("cron rate limit purge failed", error);
    return null;
  });
  const reminders = await sendDueReminders();
  // A waitlist failure must not hide (or fail) the reminders already sent.
  const waitlistExpired = await expireWaitlist().catch((error: unknown) => {
    console.error("cron waitlist expiry failed", error);
    return null;
  });
  const summary = { ...reminders, waitlistExpired, rateLimitsPurged };
  console.info("cron booking-reminders", JSON.stringify(summary));
  return Response.json(summary);
}
