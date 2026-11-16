import type { TRPCRouterRecord } from "@trpc/server";

import {
  BookingReminderSubscribeSchema,
  PublicBookingTokenSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { isDemoUser } from "../../lib/demo";
import { vapidKeysFromEnv } from "../../lib/vapid-config";
import { createWebPushSender } from "../../lib/web-push-sender";
import { whatsAppReminderSender } from "../../lib/whatsapp-reminder-sender";
import { publicProcedure } from "../../trpc";
import { rateLimitedProcedure } from "../rate-limit/rate-limit.procedure";
import { RATE_LIMITS } from "../rate-limit/rate-limit.service";
import { createBookingReminderRepository } from "./booking-reminder.repository";
import { createBookingReminderService } from "./booking-reminder.service";

// Same VAPID keys as the barber's push: one browser subscription serves both.
const keys = vapidKeysFromEnv({
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT,
});

const reminders = createBookingReminderService({
  repository: createBookingReminderRepository(db),
  sender: keys ? createWebPushSender(keys) : null,
  publicKey: keys?.publicKey ?? null,
  // Same switch as the booking code: both need the dedicated WhatsApp number.
  whatsapp:
    process.env.WHATSAPP_BOOKING_CODE === "true"
      ? whatsAppReminderSender()
      : null,
  isDemoUser,
});

/** For the daily cron route: remind every booking that starts tomorrow. */
export const sendDueReminders = () => reminders.sendDue();

// No session: the booking token is the only input that selects data.
export const createBookingReminderRouter = () =>
  ({
    /** The VAPID public key the browser subscribes with; null = off. */
    publicKey: publicProcedure.query(() => reminders.publicKey()),
    status: publicProcedure
      .input(PublicBookingTokenSchema)
      .query(({ input }) => reminders.status(input.token)),
    subscribe: rateLimitedProcedure(RATE_LIMITS.reminderDevice)
      .input(BookingReminderSubscribeSchema)
      .mutation(({ input }) => {
        const { token, ...device } = input;
        return reminders.subscribe(token, device);
      }),
    unsubscribe: rateLimitedProcedure(RATE_LIMITS.reminderDevice)
      .input(PublicBookingTokenSchema)
      .mutation(({ input }) => reminders.unsubscribe(input.token)),
  }) satisfies TRPCRouterRecord;
