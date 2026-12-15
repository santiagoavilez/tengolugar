import type { db as DbClient } from "@acme/db";
import {
  Account,
  and,
  Booking,
  BookingReminder,
  count,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notExists,
  or,
  PhoneVerificationProof,
  Professional,
  Service,
  WhatsAppMessage,
} from "@acme/db";

import type { PushDevice } from "../../lib/web-push-sender";
import { WHATSAPP_REMINDER_TEMPLATE } from "../../lib/whatsapp-reminder-sender";

type DbType = typeof DbClient;

const ACTIVE = ["confirmed", "pending_deposit"] as const;

// Public writes start from the booking token (the only key the client holds);
// the reminder rows are then addressed by the booking id resolved from it.
export const createBookingReminderRepository = (db: DbType) => {
  const findBookingByToken = async (token: string) => {
    const [row] = await db
      .select({
        id: Booking.id,
        accountId: Booking.accountId,
        status: Booking.status,
        startsAt: Booking.startsAt,
      })
      .from(Booking)
      .where(
        and(eq(Booking.accessToken, token), eq(Booking.kind, "appointment")),
      )
      .limit(1);
    return row ?? null;
  };

  const hasReminder = async (bookingId: string) => {
    const [row] = await db
      .select({ id: BookingReminder.id })
      .from(BookingReminder)
      .where(eq(BookingReminder.bookingId, bookingId))
      .limit(1);
    return !!row;
  };

  /** One device per booking: a new one replaces it. */
  const upsert = async (
    accountId: string,
    bookingId: string,
    device: PushDevice,
  ) => {
    const keys = {
      endpoint: device.endpoint,
      p256dh: device.p256dh,
      auth: device.auth,
    };
    await db
      .insert(BookingReminder)
      .values({ accountId, bookingId, ...keys })
      .onConflictDoUpdate({
        target: BookingReminder.bookingId,
        set: { ...keys, updatedAt: new Date() },
      });
  };

  const remove = async (bookingId: string) => {
    await db
      .delete(BookingReminder)
      .where(eq(BookingReminder.bookingId, bookingId));
  };

  /** Push devices of active, not yet reminded bookings starting in [from, to). */
  const listUnsent = (from: Date, to: Date) =>
    db
      .select({
        id: BookingReminder.id,
        bookingId: Booking.id,
        endpoint: BookingReminder.endpoint,
        p256dh: BookingReminder.p256dh,
        auth: BookingReminder.auth,
        startsAt: Booking.startsAt,
        accessToken: Booking.accessToken,
        timezone: Account.timezone,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
        plan: Account.plan,
        professionalName: Professional.name,
        serviceName: Service.name,
      })
      .from(BookingReminder)
      .innerJoin(Booking, eq(Booking.id, BookingReminder.bookingId))
      .innerJoin(Account, eq(Account.id, Booking.accountId))
      .innerJoin(
        Professional,
        and(
          eq(Professional.id, Booking.professionalId),
          eq(Professional.accountId, Booking.accountId),
        ),
      )
      .leftJoin(Service, eq(Service.id, Booking.serviceId))
      .where(
        and(
          isNull(Booking.reminderSentAt),
          inArray(Booking.status, [...ACTIVE]),
          gte(Booking.startsAt, from),
          lt(Booking.startsAt, to),
        ),
      );

  /**
   * Marks the booking reminded by push only if nobody did (another run, or
   * the barber by WhatsApp) and its device is still there (a failed push of
   * an overlapping run releases the booking AND drops the device): true =
   * this run owns it. Called BEFORE the push, so no booking is pushed twice.
   */
  const claim = async (bookingId: string, reminderId: string, at: Date) => {
    const claimed = await db
      .update(Booking)
      .set({ reminderSentAt: at, reminderChannel: "push" })
      .where(
        and(
          eq(Booking.id, bookingId),
          isNull(Booking.reminderSentAt),
          activeAt(at),
          // Still this booking's device: a reschedule moves it to the new row.
          exists(
            db
              .select({ id: BookingReminder.id })
              .from(BookingReminder)
              .where(
                and(
                  eq(BookingReminder.id, reminderId),
                  eq(BookingReminder.bookingId, Booking.id),
                ),
              ),
          ),
        ),
      )
      .returning({ id: Booking.id });
    return claimed.length > 0;
  };

  /**
   * A push that failed: undo its claim and forget the device, together, so
   * the booking falls into the barber's WhatsApp list.
   */
  const release = (bookingId: string, reminderId: string) =>
    db.transaction(async (tx) => {
      await tx
        .update(Booking)
        .set({ reminderSentAt: null, reminderChannel: null })
        .where(
          and(eq(Booking.id, bookingId), eq(Booking.reminderChannel, "push")),
        );
      await tx
        .delete(BookingReminder)
        .where(eq(BookingReminder.id, reminderId));
    });

  // Still happening at `at`: a cancelled booking (a reschedule cancels the old
  // row and moves its device and token) or a dead hold is never reminded.
  const activeAt = (at: Date) =>
    or(
      eq(Booking.status, "confirmed"),
      and(
        eq(Booking.status, "pending_deposit"),
        or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, at)),
      ),
    );

  // One attempt: a send Meta refused stays in the barber's manual list
  // instead of being retried (and maybe billed) every hour.
  // shortcut: anti-join without a bookingId index, add one if whatsapp_message grows large.
  const noRefusedWhatsApp = () =>
    notExists(
      db
        .select({ id: WhatsAppMessage.id })
        .from(WhatsAppMessage)
        .where(
          and(
            eq(WhatsAppMessage.bookingId, Booking.id),
            eq(WhatsAppMessage.template, WHATSAPP_REMINDER_TEMPLATE),
            eq(WhatsAppMessage.outcome, "failed"),
          ),
        ),
    );

  // The client proved the phone when booking (a proof valid at `createdAt`).
  // Without a code (the plan's messages were spent) the number may be a typo:
  // the private link must never reach it, even after the bucket refills.
  const phoneProvenAtBooking = () =>
    exists(
      db
        .select({ id: PhoneVerificationProof.id })
        .from(PhoneVerificationProof)
        .where(
          and(
            eq(PhoneVerificationProof.accountId, Booking.accountId),
            eq(PhoneVerificationProof.phone, Booking.clientPhone),
            lte(PhoneVerificationProof.createdAt, Booking.createdAt),
            gt(PhoneVerificationProof.expiresAt, Booking.createdAt),
          ),
        ),
    );

  // A function: the repository must not touch `db` until a query runs.
  const noPushDevice = () =>
    notExists(
      db
        .select({ id: BookingReminder.id })
        .from(BookingReminder)
        .where(eq(BookingReminder.bookingId, Booking.id)),
    );

  /**
   * Bookings in [from, to) the WhatsApp API may remind: the same rule as the
   * barber's manual list (active, not reminded, a phone, no push device)
   * plus the private link the template's button
   * opens, so only bookings the client made themselves, with a phone proven
   * by a WhatsApp code when they booked.
   */
  const listWhatsAppDue = (from: Date, to: Date) =>
    db
      .select({
        bookingId: Booking.id,
        accountId: Booking.accountId,
        startsAt: Booking.startsAt,
        accessToken: Booking.accessToken,
        clientName: Booking.clientName,
        clientPhone: Booking.clientPhone,
        timezone: Account.timezone,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
        plan: Account.plan,
        professionalName: Professional.name,
        professionalClerkUserId: Professional.clerkUserId,
        professionalWhatsapp: Professional.whatsapp,
        serviceName: Service.name,
        locationName: Booking.locationName,
        locationAddress: Booking.locationAddress,
      })
      .from(Booking)
      .innerJoin(Account, eq(Account.id, Booking.accountId))
      .innerJoin(
        Professional,
        and(
          eq(Professional.id, Booking.professionalId),
          eq(Professional.accountId, Booking.accountId),
        ),
      )
      .leftJoin(Service, eq(Service.id, Booking.serviceId))
      .where(
        and(
          eq(Booking.kind, "appointment"),
          or(
            eq(Booking.status, "confirmed"),
            and(
              eq(Booking.status, "pending_deposit"),
              or(
                isNull(Booking.holdExpiresAt),
                gt(Booking.holdExpiresAt, from),
              ),
            ),
          ),
          isNull(Booking.reminderSentAt),
          isNotNull(Booking.clientPhone),
          isNotNull(Booking.accessToken),
          gte(Booking.startsAt, from),
          lt(Booking.startsAt, to),
          noPushDevice(),
          noRefusedWhatsApp(),
          phoneProvenAtBooking(),
        ),
      );

  /**
   * Like `claim`, for the WhatsApp API: true = this run owns the reminder.
   * Never over a push device (subscribed since the list was read).
   */
  const claimWhatsApp = async (bookingId: string, at: Date) => {
    const claimed = await db
      .update(Booking)
      .set({ reminderSentAt: at, reminderChannel: "whatsapp_api" })
      .where(
        and(
          eq(Booking.id, bookingId),
          isNull(Booking.reminderSentAt),
          activeAt(at),
          noPushDevice(),
          // Also here: another run may have refused it after this one read its list.
          noRefusedWhatsApp(),
        ),
      )
      .returning({ id: Booking.id });
    return claimed.length > 0;
  };

  /** A send Meta refused: back to the barber's manual list. */
  const releaseWhatsApp = async (bookingId: string) => {
    await db
      .update(Booking)
      .set({ reminderSentAt: null, reminderChannel: null })
      .where(
        and(
          eq(Booking.id, bookingId),
          eq(Booking.reminderChannel, "whatsapp_api"),
        ),
      );
  };

  /** Messages of every template Meta accepted or may have delivered, per account, in [from, to): the plan's bucket. */
  const countWhatsAppMessages = async (
    accountIds: string[],
    from: Date,
    to: Date,
  ) => {
    if (accountIds.length === 0) return [];
    return db
      .select({ accountId: WhatsAppMessage.accountId, sent: count() })
      .from(WhatsAppMessage)
      .where(
        and(
          inArray(WhatsAppMessage.accountId, accountIds),
          inArray(WhatsAppMessage.outcome, ["sent", "unconfirmed"]),
          gte(WhatsAppMessage.createdAt, from),
          lt(WhatsAppMessage.createdAt, to),
        ),
      )
      .groupBy(WhatsAppMessage.accountId);
  };

  const drop = async (id: string) => {
    await db.delete(BookingReminder).where(eq(BookingReminder.id, id));
  };

  return {
    findBookingByToken,
    hasReminder,
    upsert,
    remove,
    listUnsent,
    claim,
    release,
    drop,
    listWhatsAppDue,
    claimWhatsApp,
    releaseWhatsApp,
    countWhatsAppMessages,
  };
};
export type BookingReminderRepository = ReturnType<
  typeof createBookingReminderRepository
>;
