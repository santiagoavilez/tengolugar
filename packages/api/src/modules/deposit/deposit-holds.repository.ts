import type { db as Db } from "@acme/db";
import {
  Account,
  and,
  asc,
  Booking,
  BookingReminder,
  eq,
  exists,
  gt,
  isNotNull,
  isNull,
  lte,
  Professional,
  sql,
} from "@acme/db";

import type { PushDevice } from "../../lib/web-push-sender";

const BATCH_SIZE = 25;
interface HoldKey {
  id: string;
  accountId: string;
  professionalId: string;
}

export const createDepositHoldRepository = (db: typeof Db) => {
  const unpaid = () =>
    and(
      eq(Booking.kind, "appointment"),
      eq(Booking.status, "pending_deposit"),
      isNull(Booking.depositProofUploadedAt),
    );
  const owns = (key: HoldKey) =>
    and(
      eq(Booking.id, key.id),
      eq(Booking.accountId, key.accountId),
      eq(Booking.professionalId, key.professionalId),
    );
  const deviceMatches = (key: HoldKey, device: PushDevice & { id: string }) =>
    and(
      eq(BookingReminder.id, device.id),
      eq(BookingReminder.accountId, key.accountId),
      eq(BookingReminder.bookingId, key.id),
      eq(BookingReminder.endpoint, device.endpoint),
      eq(BookingReminder.p256dh, device.p256dh),
      eq(BookingReminder.auth, device.auth),
    );

  // Cross-account cron discovery, like receipt retention. Writes still use the
  // account and professional IDs from the selected booking.
  const candidates = () =>
    db
      .select({
        id: Booking.id,
        accountId: Booking.accountId,
        professionalId: Booking.professionalId,
        status: Booking.status,
        depositProofUploadedAt: Booking.depositProofUploadedAt,
        startsAt: Booking.startsAt,
        holdExpiresAt: Booking.holdExpiresAt,
        token: Booking.accessToken,
        timezone: Account.timezone,
        businessName: Booking.locationName,
        professionalName: Professional.name,
        device: {
          id: BookingReminder.id,
          endpoint: BookingReminder.endpoint,
          p256dh: BookingReminder.p256dh,
          auth: BookingReminder.auth,
        },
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
      .leftJoin(
        BookingReminder,
        and(
          eq(BookingReminder.bookingId, Booking.id),
          eq(BookingReminder.accountId, Booking.accountId),
        ),
      );

  const due = (at: Date) => {
    const window = sql`(${Booking.holdExpiresAt} - ${Booking.createdAt})`;
    return and(
      unpaid(),
      gt(Booking.holdExpiresAt, at),
      isNotNull(Booking.accessToken),
      isNull(Booking.depositReminderSentAt),
      sql`${window} >= interval '10 minutes'`,
      sql`(${Booking.holdExpiresAt} - ${at.toISOString()}::timestamptz) * 3 <= ${window}`,
    );
  };

  return {
    listExpiring: (at: Date) =>
      candidates()
        .where(and(unpaid(), lte(Booking.holdExpiresAt, at)))
        .orderBy(asc(Booking.holdExpiresAt), asc(Booking.id))
        .limit(BATCH_SIZE),
    listDue: (at: Date) =>
      candidates()
        .where(and(due(at), isNotNull(BookingReminder.id)))
        .orderBy(asc(Booking.holdExpiresAt), asc(Booking.id))
        .limit(BATCH_SIZE),
    async expire(key: HoldKey, at: Date, status: "expired") {
      const rows = await db
        .update(Booking)
        .set({ status, updatedAt: at })
        .where(and(owns(key), unpaid(), lte(Booking.holdExpiresAt, at)))
        .returning({ id: Booking.id });
      return rows.length > 0;
    },
    async claimReminder(
      key: HoldKey,
      device: PushDevice & { id: string },
      at: Date,
    ) {
      const rows = await db
        .update(Booking)
        .set({ depositReminderSentAt: at })
        .where(
          and(
            owns(key),
            due(at),
            exists(
              db
                .select({ id: BookingReminder.id })
                .from(BookingReminder)
                .where(deviceMatches(key, device)),
            ),
          ),
        )
        .returning({ id: Booking.id });
      return rows.length > 0;
    },
    async dropDevice(key: HoldKey, device: PushDevice & { id: string }) {
      const rows = await db
        .delete(BookingReminder)
        .where(deviceMatches(key, device))
        .returning({ id: BookingReminder.id });
      return rows.length > 0;
    },
  };
};

export type DepositHoldRepository = ReturnType<
  typeof createDepositHoldRepository
>;
