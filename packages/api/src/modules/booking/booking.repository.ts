import type { db as DbClient } from "@acme/db";
import {
  Account,
  and,
  asc,
  Booking,
  BookingReminder,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  notInArray,
  or,
  Professional,
  ScheduleConflictError,
  ScheduleException,
  Service,
  sql,
  WeeklySchedule,
} from "@acme/db";

type DbType = typeof DbClient;
// Shared by the list and history: punctuation never splits a phone identity.
const clientKey = sql<string>`coalesce(nullif(regexp_replace(coalesce(${Booking.clientPhone}, ''), '[^0-9]', '', 'g'), ''), 'name:' || lower(btrim(${Booking.clientName})))`;
export type TxType = Parameters<Parameters<DbType["transaction"]>[0]>[0];

interface Slot {
  startsAt: Date;
  endsAt: Date;
}

export const lockBookingSchedule = (
  tx: TxType,
  accountId: string,
  professionalId: string,
) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`schedule:${accountId}:${professionalId}`}))`,
  );

export const hasScheduleException = async (
  tx: TxType,
  accountId: string,
  professionalId: string,
  slot: Slot,
) => {
  const [exception] = await tx
    .select({ id: ScheduleException.id })
    .from(ScheduleException)
    .where(
      and(
        eq(ScheduleException.accountId, accountId),
        eq(ScheduleException.professionalId, professionalId),
        lt(ScheduleException.startsAt, slot.endsAt),
        gt(ScheduleException.endsAt, slot.startsAt),
      ),
    )
    .limit(1);
  return !!exception;
};

export const expireOverlappingHolds = (
  tx: TxType,
  accountId: string,
  professionalId: string,
  slot: Slot,
  now: Date,
) =>
  tx
    .update(Booking)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        eq(Booking.accountId, accountId),
        eq(Booking.professionalId, professionalId),
        eq(Booking.status, "pending_deposit"),
        lte(Booking.holdExpiresAt, now),
        isNull(Booking.depositProofUploadedAt),
        lt(Booking.startsAt, slot.endsAt),
        gt(Booking.endsAt, slot.startsAt),
      ),
    );

export type BookingData = Omit<
  typeof Booking.$inferInsert,
  "id" | "accountId" | "professionalId" | "createdAt" | "updatedAt"
>;

// EVERY barber-owned query is filtered by accountId AND professionalId (both
// from ctx): a row owned by another barber is simply "not found".
export const createBookingRepository = (db: DbType) => {
  const owned = (accountId: string, professionalId: string) =>
    and(
      eq(Booking.accountId, accountId),
      eq(Booking.professionalId, professionalId),
    );

  const findAccount = async (accountId: string) => {
    const [row] = await db
      .select({
        timezone: Account.timezone,
        locationName: Account.locationName,
        locationAddress: Account.locationAddress,
      })
      .from(Account)
      .where(eq(Account.id, accountId))
      .limit(1);
    return row ?? null;
  };

  const findCancellationNoticeProfile = async (
    accountId: string,
    professionalId: string,
  ) => {
    const [row] = await db
      .select({
        timezone: Account.timezone,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
        plan: Account.plan,
        name: Professional.name,
        slug: Professional.slug,
      })
      .from(Professional)
      .innerJoin(Account, eq(Account.id, Professional.accountId))
      .where(
        and(
          eq(Professional.accountId, accountId),
          eq(Professional.id, professionalId),
        ),
      )
      .limit(1);
    return row ?? null;
  };

  const listWeekly = (
    accountId: string,
    professionalId: string,
    dayOfWeek: number,
  ) =>
    db.query.WeeklySchedule.findMany({
      where: and(
        eq(WeeklySchedule.accountId, accountId),
        eq(WeeklySchedule.professionalId, professionalId),
        eq(WeeklySchedule.dayOfWeek, dayOfWeek),
      ),
      orderBy: asc(WeeklySchedule.startMinute),
    });

  // Rows overlapping the half-open range [from, to).
  const listExceptions = (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) =>
    db.query.ScheduleException.findMany({
      where: and(
        eq(ScheduleException.accountId, accountId),
        eq(ScheduleException.professionalId, professionalId),
        lt(ScheduleException.startsAt, to),
        gt(ScheduleException.endsAt, from),
      ),
      orderBy: asc(ScheduleException.startsAt),
    });

  // Hide cancellations and expired holds, including holds not yet marked expired.
  const listBookings = (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
    now: Date,
  ) =>
    db
      .select({
        booking: Booking,
        service: {
          id: Service.id,
          name: Service.name,
          durationMin: Service.durationMin,
          price: Service.price,
        },
        // The client's push device for the day-before reminder; null = none.
        pushDevice: BookingReminder.id,
      })
      .from(Booking)
      .leftJoin(Service, eq(Service.id, Booking.serviceId))
      .leftJoin(BookingReminder, eq(BookingReminder.bookingId, Booking.id))
      .where(
        and(
          owned(accountId, professionalId),
          lt(Booking.startsAt, to),
          gt(Booking.endsAt, from),
          notInArray(Booking.status, ["cancelled", "expired"]),
          or(
            ne(Booking.status, "pending_deposit"),
            isNull(Booking.holdExpiresAt),
            gt(Booking.holdExpiresAt, now),
          ),
        ),
      )
      .orderBy(asc(Booking.startsAt));

  const findService = async (
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const row = await db.query.Service.findFirst({
      where: and(
        eq(Service.accountId, accountId),
        eq(Service.professionalId, professionalId),
        eq(Service.id, id),
      ),
    });
    return row ?? null;
  };

  const listActiveServicesWithUses = (
    accountId: string,
    professionalId: string,
  ) =>
    db
      .select({
        id: Service.id,
        name: Service.name,
        durationMin: Service.durationMin,
        price: Service.price,
        uses: sql<number>`count(${Booking.id})::int`,
      })
      .from(Service)
      .leftJoin(
        Booking,
        and(
          eq(Booking.serviceId, Service.id),
          owned(accountId, professionalId),
          eq(Booking.kind, "appointment"),
          inArray(Booking.status, ["confirmed", "completed", "no_show"]),
        ),
      )
      .where(
        and(
          eq(Service.accountId, accountId),
          eq(Service.professionalId, professionalId),
          eq(Service.isActive, true),
        ),
      )
      .groupBy(Service.id)
      .orderBy(asc(Service.name), asc(Service.id));

  // ADR 0004: a timed-out hold still blocks in Postgres until marked expired,
  // so expire the holds overlapping the new range right before the
  // insert, in the same transaction. A 23P01 on insert rolls both back.
  // `guard` runs after the schedule lock (e.g. a serialized limit check);
  // throwing from it aborts the insert.
  const insertBooking = (
    accountId: string,
    professionalId: string,
    data: BookingData,
    now: Date,
    guard?: (tx: TxType) => Promise<void>,
    // Runs after the insert, in the same transaction (a reschedule moves rows
    // that reference the old booking to the new one).
    after?: (tx: TxType, row: typeof Booking.$inferSelect) => Promise<void>,
  ) =>
    db.transaction(async (tx) => {
      // Both inserts lock before reading the other table, including public reschedules.
      await lockBookingSchedule(tx, accountId, professionalId);
      await guard?.(tx);
      const historical =
        data.kind === "appointment" &&
        data.status === "completed" &&
        data.startsAt < now;
      const hasException = await hasScheduleException(
        tx,
        accountId,
        professionalId,
        data,
      );
      // Only client bookings (createdBy null) are kept out of exceptions; the
      // barber may squeeze someone into their own break, as before BOOK-003.
      if (!data.createdBy && !historical && hasException)
        throw new ScheduleConflictError();
      if (historical) {
        // Completed rows bypass the exclusion constraint, so a retried save
        // (double submit, lost response) would duplicate the visit. Under the
        // schedule lock, return the identical row instead. The first attempt
        // may have landed before endsAt as confirmed, so match both statuses.
        const [same] = await tx
          .select()
          .from(Booking)
          .where(
            and(
              owned(accountId, professionalId),
              eq(Booking.kind, "appointment"),
              inArray(Booking.status, ["confirmed", "completed"]),
              eq(Booking.startsAt, data.startsAt),
              data.serviceId
                ? eq(Booking.serviceId, data.serviceId)
                : isNull(Booking.serviceId),
              eq(Booking.clientName, data.clientName ?? ""),
              data.clientPhone
                ? eq(Booking.clientPhone, data.clientPhone)
                : isNull(Booking.clientPhone),
            ),
          )
          .limit(1);
        if (same) return { ...same, overlapWarning: false };
      }
      let overlapWarning = historical && hasException;
      if (historical) {
        const overlaps = await tx
          .select({ id: Booking.id })
          .from(Booking)
          .where(
            and(
              owned(accountId, professionalId),
              lt(Booking.startsAt, data.endsAt),
              gt(Booking.endsAt, data.startsAt),
              notInArray(Booking.status, ["cancelled", "expired"]),
              or(
                ne(Booking.status, "pending_deposit"),
                isNull(Booking.holdExpiresAt),
                gt(Booking.holdExpiresAt, now),
              ),
            ),
          )
          .limit(1);
        overlapWarning ||= overlaps.length > 0;
      }
      if (!historical)
        await expireOverlappingHolds(tx, accountId, professionalId, data, now);
      const [row] = await tx
        .insert(Booking)
        .values({ ...data, accountId, professionalId })
        .returning();
      if (!row) throw new Error("Booking insert returned no row");
      await after?.(tx, row);
      return { ...row, overlapWarning };
    });

  const findBooking = async (
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const row = await db.query.Booking.findFirst({
      where: and(owned(accountId, professionalId), eq(Booking.id, id)),
    });
    return row ?? null;
  };

  const markCancelled = async (
    accountId: string,
    professionalId: string,
    id: string,
    now: Date,
    cancellationReason: string | null = null,
  ) => {
    const [row] = await db
      .update(Booking)
      .set({
        status: "cancelled",
        cancelledBy: "professional",
        cancelledAt: now,
        cancellationReason,
        updatedAt: now,
      })
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.id, id),
          // A stale cancellation must not erase the chance to send a late receipt.
          or(
            eq(Booking.status, "confirmed"),
            and(
              eq(Booking.status, "pending_deposit"),
              or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, now)),
            ),
          ),
        ),
      )
      .returning();
    return row ?? null;
  };

  const claimCancellationNotice = async (
    accountId: string,
    professionalId: string,
    id: string,
    at: Date,
  ) => {
    const rows = await db
      .update(Booking)
      .set({ cancellationNoticeSentAt: at })
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.id, id),
          eq(Booking.status, "cancelled"),
          eq(Booking.cancelledBy, "professional"),
          isNull(Booking.cancellationNoticeSentAt),
        ),
      )
      .returning({ id: Booking.id });
    return rows.length > 0;
  };

  const releaseCancellationNotice = async (
    accountId: string,
    professionalId: string,
    id: string,
    at: Date,
  ) => {
    await db
      .update(Booking)
      .set({ cancellationNoticeSentAt: null })
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.id, id),
          eq(Booking.cancellationNoticeSentAt, at),
        ),
      );
  };

  // Attendance only for a started appointment that is not cancelled nor an
  // unpaid hold; a concurrent cancel makes this match nothing.
  const markAttendance = async (
    accountId: string,
    professionalId: string,
    id: string,
    status: "completed" | "no_show",
    now: Date,
  ) => {
    const [row] = await db
      .update(Booking)
      .set({ status, attendanceMarkedAt: now, updatedAt: now })
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.id, id),
          eq(Booking.kind, "appointment"),
          or(
            inArray(Booking.status, ["confirmed", "completed", "no_show"]),
            status === "no_show"
              ? and(
                  eq(Booking.status, "pending_deposit"),
                  isNotNull(Booking.depositProofUploadedAt),
                  isNull(Booking.holdExpiresAt),
                )
              : undefined,
          ),
          lte(Booking.startsAt, now),
        ),
      )
      .returning();
    return row ?? null;
  };

  // Appointments starting in [from, to) that count for attendance, with the
  // price of their service (lost money of a no-show).
  const listAttendance = (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) =>
    db
      .select({
        startsAt: Booking.startsAt,
        createdAt: Booking.createdAt,
        status: Booking.status,
        price: sql<number | null>`coalesce(${Booking.price}, ${Service.price})`,
      })
      .from(Booking)
      .leftJoin(Service, eq(Service.id, Booking.serviceId))
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.kind, "appointment"),
          inArray(Booking.status, ["confirmed", "completed", "no_show"]),
          gte(Booking.startsAt, from),
          lt(Booking.startsAt, to),
        ),
      );

  // Appointments in [from, to) still to remind by hand: active (an expired
  // hold is dead), not reminded, and a phone to write to. `hasPush` says
  // whether a device waits for the cron; whether a run is left is the service's.
  const listReminderCandidates = (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
    now: Date,
  ) =>
    db
      .select({
        id: Booking.id,
        startsAt: Booking.startsAt,
        createdAt: Booking.createdAt,
        clientName: Booking.clientName,
        clientPhone: Booking.clientPhone,
        serviceName: Service.name,
        professionalName: Professional.name,
        hasPush: sql<boolean>`${BookingReminder.id} is not null`,
      })
      .from(Booking)
      .innerJoin(
        Professional,
        and(
          eq(Professional.id, Booking.professionalId),
          eq(Professional.accountId, Booking.accountId),
        ),
      )
      .leftJoin(Service, eq(Service.id, Booking.serviceId))
      .leftJoin(BookingReminder, eq(BookingReminder.bookingId, Booking.id))
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.kind, "appointment"),
          or(
            eq(Booking.status, "confirmed"),
            and(
              eq(Booking.status, "pending_deposit"),
              or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, now)),
            ),
          ),
          isNull(Booking.reminderSentAt),
          isNotNull(Booking.clientPhone),
          gte(Booking.startsAt, from),
          lt(Booking.startsAt, to),
        ),
      )
      .orderBy(asc(Booking.startsAt));

  /**
   * One row per client of the barber's appointments (cancelled included): the
   * same WhatsApp digits are one client, and without a number the same name.
   * The name and number shown are the latest ones used. Newest first.
   */
  const listClients = (accountId: string, professionalId: string) => {
    const phone = sql`nullif(btrim(${Booking.clientPhone}), '')`;
    // shortcut: no paging; one barber's clients fit in a page for years.
    return db
      .select({
        key: clientKey,
        // The oldest booking's random id stays stable when this client books again.
        recordId: sql<string>`(array_agg(${Booking.id} order by ${Booking.createdAt}, ${Booking.id}))[1]`,
        name: sql<string>`(array_agg(${Booking.clientName} order by ${Booking.startsAt} desc))[1]`,
        phone: sql<
          string | null
        >`(array_agg(${phone} order by ${phone} is null, ${Booking.startsAt} desc))[1]`,
        bookings: sql<number>`count(*)::int`,
        lastStartsAt: sql<Date>`max(${Booking.startsAt})`.mapWith(
          Booking.startsAt,
        ),
      })
      .from(Booking)
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.kind, "appointment"),
          isNotNull(Booking.clientName),
          ne(sql`btrim(${Booking.clientName})`, ""),
        ),
      )
      .groupBy(clientKey)
      .orderBy(sql`max(${Booking.startsAt}) desc`);
  };

  const listClientVisits = (
    accountId: string,
    professionalId: string,
    key: string,
  ) =>
    db
      .select({
        id: Booking.id,
        startsAt: Booking.startsAt,
        serviceName: Service.name,
        status: Booking.status,
        price: sql<number | null>`coalesce(${Booking.price}, ${Service.price})`,
      })
      .from(Booking)
      .leftJoin(
        Service,
        and(
          eq(Service.id, Booking.serviceId),
          eq(Service.accountId, accountId),
          eq(Service.professionalId, professionalId),
        ),
      )
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.kind, "appointment"),
          eq(clientKey, key),
        ),
      )
      .orderBy(desc(Booking.startsAt), desc(Booking.id));

  /**
   * Claims the reminder for the barber's WhatsApp: null when it was already
   * reminded (by push or by hand), push is on its way, or the booking is not
   * theirs. `overPush` claims over a push device the cron will not reach.
   */
  const markReminderSent = async (
    accountId: string,
    professionalId: string,
    id: string,
    now: Date,
    overPush = false,
  ) => {
    const [row] = await db
      .update(Booking)
      .set({
        reminderSentAt: now,
        reminderChannel: "whatsapp_manual",
        updatedAt: now,
      })
      .where(
        and(
          owned(accountId, professionalId),
          eq(Booking.id, id),
          eq(Booking.kind, "appointment"),
          isNull(Booking.reminderSentAt),
          // A stale list must not mark a cancelled booking or a lapsed hold.
          or(
            eq(Booking.status, "confirmed"),
            and(
              eq(Booking.status, "pending_deposit"),
              or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, now)),
            ),
          ),
          // A client with push keeps it: the barber's extra WhatsApp is not
          // recorded, or it would cancel tomorrow's push.
          overPush
            ? undefined
            : notExists(
                db
                  .select({ id: BookingReminder.id })
                  .from(BookingReminder)
                  .where(eq(BookingReminder.bookingId, Booking.id)),
              ),
        ),
      )
      .returning({
        id: Booking.id,
        reminderSentAt: Booking.reminderSentAt,
        reminderChannel: Booking.reminderChannel,
      });
    return row ?? null;
  };

  return {
    findAccount,
    findCancellationNoticeProfile,
    listWeekly,
    listExceptions,
    listBookings,
    findService,
    listActiveServicesWithUses,
    insertBooking,
    findBooking,
    markCancelled,
    claimCancellationNotice,
    releaseCancellationNotice,
    markAttendance,
    listAttendance,
    listReminderCandidates,
    markReminderSent,
    listClients,
    listClientVisits,
  };
};
// The existing booking service does not depend on the copilot's read.
export type BookingRepository = Omit<
  ReturnType<typeof createBookingRepository>,
  "listActiveServicesWithUses"
>;
