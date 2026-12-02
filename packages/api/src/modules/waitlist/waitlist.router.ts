import type { TRPCRouterRecord } from "@trpc/server";

import { JoinWaitlistSchema, MarkWaitlistNotifiedSchema } from "@acme/db";
import { db } from "@acme/db/client";

import type { WaitlistHooks } from "./waitlist.service";
import { isDemoUser } from "../../lib/demo";
import { vapidKeysFromEnv } from "../../lib/vapid-config";
import { createWebPushSender } from "../../lib/web-push-sender";
import { whatsAppCodeSender } from "../../lib/whatsapp-code-sender";
import { professionalProcedure } from "../../trpc";
import { createPhoneVerificationRepository } from "../phone-verification/phone-verification.repository";
import { createPhoneVerificationService } from "../phone-verification/phone-verification.service";
import { rateLimitedProcedure } from "../rate-limit/rate-limit.procedure";
import { RATE_LIMITS } from "../rate-limit/rate-limit.service";
import { createWhatsAppMessageRepository } from "../whatsapp-message/whatsapp-message.repository";
import { createWaitlistRepository } from "./waitlist.repository";
import { createWaitlistService, withinBudget } from "./waitlist.service";

// Same VAPID keys as every other push: one browser subscription serves all.
const keys = vapidKeysFromEnv({
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT,
});

const phoneVerification = createPhoneVerificationService({
  repository: createPhoneVerificationRepository(db),
  sender: whatsAppCodeSender(createWhatsAppMessageRepository(db).record),
});
// Same rule as public booking: the code flag, and never for the demo barber.
const requirePhoneCode = process.env.WHATSAPP_BOOKING_CODE === "true";

const waitlist = createWaitlistService({
  repository: createWaitlistRepository(db),
  sender: keys ? createWebPushSender(keys) : null,
  isPhoneProven: (owner, phone, proofToken) =>
    !requirePhoneCode || isDemoUser(owner.clerkUserId)
      ? Promise.resolve(true)
      : phoneVerification.isVerified(owner.accountId, phone, proofToken),
});

/** Most a cancellation or a booking waits for the waitlist, like the barber's notice. */
const SLOT_FREED_BUDGET_MS = 3500;

/** For the booking modules: a cancellation frees a slot, a booking closes an entry. */
export const waitlistHooks: WaitlistHooks = {
  onSlotFreed: (slot) =>
    withinBudget(waitlist.onSlotFreed(slot), SLOT_FREED_BUDGET_MS),
  // A confirmed booking never waits long on closing the entry either.
  onBooked: (professionalId, phone, accountId) =>
    withinBudget(
      accountId
        ? waitlist.onBooked(professionalId, phone, accountId)
        : waitlist.onBooked(professionalId, phone),
      SLOT_FREED_BUDGET_MS,
    ),
};

/** For the daily cron route. */
export const expireWaitlist = () => waitlist.expireDue();

export const createWaitlistRouter = () =>
  ({
    // No session: the slug is the only input that selects the barber.
    join: rateLimitedProcedure(RATE_LIMITS.waitlistJoin)
      .input(JoinWaitlistSchema)
      .mutation(({ input }) => waitlist.join(input)),
    /** "Avisar a lista de espera": freed slots x waiting clients without push. */
    pending: professionalProcedure.query(({ ctx }) =>
      waitlist.pending(ctx.accountId, ctx.professionalId, ctx.auth.userId),
    ),
    markNotified: professionalProcedure
      .input(MarkWaitlistNotifiedSchema)
      .mutation(({ ctx, input }) =>
        waitlist.markNotified(
          ctx.accountId,
          ctx.professionalId,
          input.entryId,
          input.startsAt,
        ),
      ),
  }) satisfies TRPCRouterRecord;
