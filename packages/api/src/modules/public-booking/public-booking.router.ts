import type { TRPCRouterRecord } from "@trpc/server";

import {
  PublicBookingTokenSchema,
  PublicCreateBookingSchema,
  PublicProfileSchema,
  PublicRequestCodeSchema,
  PublicRescheduleBookingSchema,
  PublicRescheduleSlotsSchema,
  PublicSlotsSchema,
  PublicVerifyCodeSchema,
  PublicWeekSlotsSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { cloudinaryDepositProofs } from "../../lib/cloudinary-deposit-proofs";
import { isDemoUser } from "../../lib/demo";
import { createWhatsAppBudget } from "../../lib/whatsapp-budget";
import { whatsAppCodeSender } from "../../lib/whatsapp-code-sender";
import { publicProcedure } from "../../trpc";
import { recordNotice } from "../notification/notification.router";
import { createPhoneVerificationRepository } from "../phone-verification/phone-verification.repository";
import { createPhoneVerificationService } from "../phone-verification/phone-verification.service";
import { notifyBarber } from "../push/push.router";
import { rateLimitedProcedure } from "../rate-limit/rate-limit.procedure";
import { createRateLimitRepository } from "../rate-limit/rate-limit.repository";
import {
  clientIp,
  createRateLimitService,
  RATE_LIMITS,
} from "../rate-limit/rate-limit.service";
import { waitlistHooks } from "../waitlist/waitlist.router";
import { createWhatsAppMessageRepository } from "../whatsapp-message/whatsapp-message.repository";
import { createPublicBookingRepository } from "./public-booking.repository";
import { createPublicBookingService } from "./public-booking.service";

const publicBooking = createPublicBookingService({
  repository: createPublicBookingRepository(db),
  phoneVerification: createPhoneVerificationService({
    repository: createPhoneVerificationRepository(db),
    sender: whatsAppCodeSender(createWhatsAppMessageRepository(db).record),
  }),
  notifyBarber,
  isDemoUser,
  requirePhoneCode: process.env.WHATSAPP_BOOKING_CODE === "true",
  whatsappBudget: createWhatsAppBudget(
    createWhatsAppMessageRepository(db).countSent,
  ),
  recordNotice,
  waitlist: waitlistHooks,
  depositProofs: cloudinaryDepositProofs,
  readDepositProof: cloudinaryDepositProofs.read,
});

const rateLimit = createRateLimitService({
  repository: createRateLimitRepository(db),
  now: () => new Date(),
});

export const checkDepositProofRateLimit = (headers: Headers) =>
  rateLimit.check({ name: "depositProofUpload", limit: 20 }, clientIp(headers));

export const uploadDepositProof = publicBooking.uploadDepositProof;
export const openClientDepositProof = publicBooking.openDepositProof;
export const checkClientDepositProofRateLimit = (headers: Headers) =>
  rateLimit.check({ name: "depositProofRead", limit: 20 }, clientIp(headers));

// No session here: the slug and the booking token are the only inputs that
// select data, and the service resolves every owner id from them.
export const createPublicBookingRouter = () =>
  ({
    requestCode: rateLimitedProcedure(RATE_LIMITS.bookingCodeRequest)
      .input(PublicRequestCodeSchema)
      .mutation(({ input }) => publicBooking.requestCode(input)),
    verifyCode: rateLimitedProcedure(RATE_LIMITS.bookingCodeVerify)
      .input(PublicVerifyCodeSchema)
      .mutation(({ input }) => publicBooking.verifyCode(input)),
    activeSlugs: publicProcedure.query(() => publicBooking.activeSlugs()),
    profile: publicProcedure
      .input(PublicProfileSchema)
      .query(({ input }) => publicBooking.profile(input.slug)),
    slots: publicProcedure
      .input(PublicSlotsSchema)
      .query(({ input }) =>
        publicBooking.slots(input.slug, input.serviceId, input.date),
      ),
    weekSlots: publicProcedure
      .input(PublicWeekSlotsSchema)
      .query(({ input }) =>
        publicBooking.weekSlots(input.slug, input.serviceId, input.weekStart),
      ),
    create: rateLimitedProcedure(RATE_LIMITS.bookingCreate)
      .input(PublicCreateBookingSchema)
      .mutation(({ input }) => publicBooking.create(input)),
    get: publicProcedure
      .input(PublicBookingTokenSchema)
      .query(({ input }) => publicBooking.get(input.token)),
    cancel: rateLimitedProcedure(RATE_LIMITS.bookingCancel)
      .input(PublicBookingTokenSchema)
      .mutation(({ input }) => publicBooking.cancel(input.token)),
    rescheduleSlots: publicProcedure
      .input(PublicRescheduleSlotsSchema)
      .query(({ input }) =>
        publicBooking.rescheduleSlots(input.token, input.date),
      ),
    reschedule: rateLimitedProcedure(RATE_LIMITS.bookingCancel)
      .input(PublicRescheduleBookingSchema)
      .mutation(({ input }) => publicBooking.reschedule(input)),
  }) satisfies TRPCRouterRecord;
