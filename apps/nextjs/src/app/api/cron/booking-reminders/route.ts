import * as Sentry from "@sentry/nextjs";

import {
  expireWaitlist,
  purgeCopilotTraces,
  purgeRateLimits,
  retryPhotoDeletions,
  sendDueReminders,
} from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";
// Give reminder batches the full Vercel Hobby Fluid compute budget.
export const maxDuration = 300;

// A stalled cleanup must leave the cron time to send reminders.
const PURGE_BUDGET_MS = 5000;

async function purgeWithinBudget(purge: () => Promise<number>, what: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      purge(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${what} purge timed out`)),
          PURGE_BUDGET_MS,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Every hour (vercel.json): remind each booking once, by push or WhatsApp,
 * when `reminderDue` says so (tomorrow's from 10:00 the day before, today's
 * when still 2 h away, never from 21:00 local on), close the waitlist entries
 * whose day has passed, drop the abuse counters older than a day, and retry
 * the photo files whose delete failed. Each step is safe to run every hour.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });
  // A missed or failed run alerts from Sentry (Crons), not only from the logs.
  // Production only: a manual local run would open a monitor environment that
  // then reports a missed run every day.
  if (env.NEXT_PUBLIC_VERCEL_ENV !== "production") return runReminders();
  return Sentry.withMonitor("booking-reminders", runReminders, {
    schedule: { type: "crontab", value: "0 * * * *" },
    checkinMargin: 30,
    maxRuntime: 6, // minutes: one more than maxDuration, so a full run is not reported as timed out
    timezone: "Etc/UTC",
  });
}

const reportedAsNull = (label: string) => (error: unknown) => {
  console.error(label, error);
  Sentry.captureException(error, { tags: { cronStep: label } });
  return null;
};

async function runReminders() {
  const rateLimitsPurged = await purgeWithinBudget(
    purgeRateLimits,
    "Rate limit",
  ).catch(reportedAsNull("cron rate limit purge failed"));
  // Masked traces are kept 30 days (odd/tasks/copilot-traces.md): before the
  // reminders, so a failing reminder run cannot keep them longer.
  const copilotTracesPurged = await purgeWithinBudget(
    purgeCopilotTraces,
    "Copilot trace",
  ).catch(reportedAsNull("cron copilot trace purge failed"));
  const reminders = await sendDueReminders();
  // A waitlist failure must not hide (or fail) the reminders already sent.
  const waitlistExpired = await expireWaitlist().catch(
    reportedAsNull("cron waitlist expiry failed"),
  );
  // Last: a slow storage call must not delay the reminders.
  const photosDeleted = await retryPhotoDeletions().catch(
    reportedAsNull("cron photo deletion retry failed"),
  );
  const summary = {
    ...reminders,
    waitlistExpired,
    rateLimitsPurged,
    copilotTracesPurged,
    photosDeleted,
  };
  console.info("cron booking-reminders", JSON.stringify(summary));
  return Response.json(summary);
}
