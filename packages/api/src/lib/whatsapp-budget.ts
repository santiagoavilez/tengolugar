import type { Plan } from "@acme/db/access-rules";
import { PLAN_LIMITS } from "@acme/db/access-rules";

/** The UTC calendar month around `at`: the window every monthly cap counts (the one /admin shows). */
export const utcMonth = (at: Date) => ({
  from: new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1)),
  to: new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1)),
});

/** Whether the account may send one more WhatsApp message this month on its plan. */
export type WhatsAppBudgetPort = (
  accountId: string,
  plan: Plan,
  at: Date,
) => Promise<boolean>;

/**
 * One monthly bucket per account shared by every paid send (booking and
 * waitlist codes, reminders, cancellation notices), counted from the send log.
 * shortcut: count-then-send is not serialized, so parallel sends can pass the cap by a few; serialize per account if that ever costs real money.
 */
export const createWhatsAppBudget =
  (
    countSent: (accountId: string, from: Date, to: Date) => Promise<number>,
  ): WhatsAppBudgetPort =>
  async (accountId, plan, at) => {
    const limit = PLAN_LIMITS[plan].whatsapp;
    if (limit === 0) return false;
    const { from, to } = utcMonth(at);
    return (await countSent(accountId, from, to)) < limit;
  };
