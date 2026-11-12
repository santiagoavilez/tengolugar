import {
  expireWaitlist,
  purgeRateLimits,
  retryPhotoDeletions,
  sendDueReminders,
} from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";

// A stalled cleanup must leave the cron time to send reminders.
const PURGE_BUDGET_MS = 5000;

async function purgeWithinBudget() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      purgeRateLimits(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Rate limit purge timed out")),
          PURGE_BUDGET_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Daily at 10:00 Argentina (vercel.json): push the client's reminder of every
 * booking tomorrow (clients without push are left to the barber's WhatsApp
 * list), close the waitlist entries whose day has passed, drop the abuse
 * counters older than a day, and retry the photo files whose delete failed.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });
  const rateLimitsPurged = await purgeWithinBudget().catch((error: unknown) => {
    console.error("cron rate limit purge failed", error);
    return null;
  });
  const reminders = await sendDueReminders();
  // A waitlist failure must not hide (or fail) the reminders already sent.
  const waitlistExpired = await expireWaitlist().catch((error: unknown) => {
    console.error("cron waitlist expiry failed", error);
    return null;
  });
  // Last: a slow storage call must not delay the reminders.
  const photosDeleted = await retryPhotoDeletions().catch((error: unknown) => {
    console.error("cron photo deletion retry failed", error);
    return null;
  });
  const summary = {
    ...reminders,
    waitlistExpired,
    rateLimitsPurged,
    photosDeleted,
  };
  console.info("cron booking-reminders", JSON.stringify(summary));
  return Response.json(summary);
}
