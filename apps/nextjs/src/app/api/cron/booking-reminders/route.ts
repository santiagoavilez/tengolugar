import { expireWaitlist, sendDueReminders } from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";

/**
 * Daily at 10:00 Argentina (vercel.json): push the client's reminder of every
 * booking tomorrow (clients without push are left to the barber's WhatsApp
 * list), and close the waitlist entries whose day has passed.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });
  const summary = {
    ...(await sendDueReminders()),
    waitlistExpired: await expireWaitlist(),
  };
  console.info("cron booking-reminders", JSON.stringify(summary));
  return Response.json(summary);
}
