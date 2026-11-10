import type { db as DbClient } from "@acme/db";
import {
  Account,
  and,
  Booking,
  BookingReminder,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lt,
  Professional,
  Service,
} from "@acme/db";

import type { PushDevice } from "../../lib/web-push-sender";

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
          exists(
            db
              .select({ id: BookingReminder.id })
              .from(BookingReminder)
              .where(eq(BookingReminder.id, reminderId)),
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
  };
};
export type BookingReminderRepository = ReturnType<
  typeof createBookingReminderRepository
>;
