import type { db as DbClient } from "@acme/db";
import {
  Account,
  and,
  asc,
  Booking,
  BookingReminder,
  count,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  or,
  Professional,
  Service,
  sql,
  WeeklySchedule,
} from "@acme/db";

import type { BookingData, TxType } from "../booking/booking.repository";
import { exclusionViolation } from "../../lib/pg-errors";
import {
  createBookingRepository,
  expireOverlappingHolds,
  hasScheduleException,
  lockBookingSchedule,
} from "../booking/booking.repository";
import {
  depositState,
  lateDepositState,
  transitionDeposit,
} from "../deposit/deposit-transition";
import { createGalleryRepository } from "../gallery/gallery.repository";

/** The phone already holds the maximum of upcoming bookings with this barber. */
export class PhoneLimitError extends Error {
  override name = "PhoneLimitError";
  constructor() {
    super("This phone already holds the maximum of upcoming bookings");
  }
}

/** A concurrent cancellation, completion or replacement won the old row. */
export class BookingChangedError extends Error {
  override name = "BookingChangedError";
  constructor() {
    super("The booking can no longer be replaced");
  }
}

type DbType = typeof DbClient;
interface DepositProofScope {
  accountId: string;
  professionalId: string;
  id: string;
  token: string;
}

// Public reads start from a slug or a token (the only keys a visitor holds),
// resolve the owner ids from the row, and then scope every query by them. The
// slot inputs and the insert are the booking module's own repository queries
// (same hold-expiry and overlap rules), reused instead of copied.
export const createPublicBookingRepository = (
  db: DbType,
  proofTime?: () => Date,
) => {
  const bookings = createBookingRepository(db);
  const gallery = createGalleryRepository(db);

  /**
   * Every active barber's link (cross-account on purpose: the sitemap lists
   * public pages only). Same visibility rule as `findProfile`.
   */
  const listActiveSlugs = () =>
    db
      .select({
        slug: Professional.slug,
        clerkUserId: Professional.clerkUserId,
      })
      .from(Professional)
      .innerJoin(Account, eq(Account.id, Professional.accountId))
      .where(eq(Professional.isActive, true))
      .orderBy(Professional.slug);

  const findProfile = async (slug: string) => {
    const [row] = await db
      .select({
        professional: {
          id: Professional.id,
          accountId: Professional.accountId,
          name: Professional.name,
          slug: Professional.slug,
          whatsapp: Professional.whatsapp,
          photoPublicId: Professional.photoPublicId,
          bio: Professional.bio,
          minLeadMinutes: Professional.minLeadMinutes,
          clerkUserId: Professional.clerkUserId,
          depositMode: Professional.depositMode,
          depositAmount: Professional.depositAmount,
          transferAlias: Professional.transferAlias,
        },
        account: {
          timezone: Account.timezone,
          slotStepMin: Account.slotStepMin,
          holdMinutes: Account.holdMinutes,
          locationName: Account.locationName,
          locationAddress: Account.locationAddress,
          city: Account.city,
          province: Account.province,
          accessStatus: Account.accessStatus,
          accessUntil: Account.accessUntil,
          plan: Account.plan,
        },
      })
      .from(Professional)
      .innerJoin(Account, eq(Account.id, Professional.accountId))
      .where(and(eq(Professional.slug, slug), eq(Professional.isActive, true)))
      .limit(1);
    return row ?? null;
  };

  const listActiveServices = (accountId: string, professionalId: string) =>
    db
      .select({
        id: Service.id,
        name: Service.name,
        durationMin: Service.durationMin,
        price: Service.price,
      })
      .from(Service)
      .where(
        and(
          eq(Service.accountId, accountId),
          eq(Service.professionalId, professionalId),
          eq(Service.isActive, true),
        ),
      )
      .orderBy(asc(Service.createdAt), asc(Service.name));

  // The whole week, for the page's hours and open status.
  const listWeek = (accountId: string, professionalId: string) =>
    db
      .select({
        dayOfWeek: WeeklySchedule.dayOfWeek,
        startMinute: WeeklySchedule.startMinute,
        endMinute: WeeklySchedule.endMinute,
      })
      .from(WeeklySchedule)
      .where(
        and(
          eq(WeeklySchedule.accountId, accountId),
          eq(WeeklySchedule.professionalId, professionalId),
        ),
      )
      .orderBy(asc(WeeklySchedule.dayOfWeek), asc(WeeklySchedule.startMinute));

  // Future appointments of one phone with one barber that still hold the
  // calendar (anti-abuse limit). Only atomic with the insert when called from
  // `insertWithPhoneLimit`, which serializes it per (barber, phone).
  const countUpcomingByPhone = async (
    exec: Pick<DbType, "select">,
    accountId: string,
    professionalId: string,
    phone: string,
    now: Date,
  ) => {
    const [row] = await exec
      .select({ total: count() })
      .from(Booking)
      .where(
        and(
          eq(Booking.accountId, accountId),
          eq(Booking.professionalId, professionalId),
          eq(Booking.kind, "appointment"),
          eq(Booking.clientPhone, phone),
          gt(Booking.startsAt, now),
          or(
            eq(Booking.status, "confirmed"),
            and(
              eq(Booking.status, "pending_deposit"),
              or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, now)),
            ),
          ),
        ),
      );
    return row?.total ?? 0;
  };

  const lockPhone = (tx: TxType, professionalId: string, phone: string) =>
    tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${professionalId}:${phone}`}))`,
    );

  // Count and insert in ONE transaction, serialized per (barber, phone) by an
  // advisory lock, so parallel requests cannot overshoot the limit.
  const insertWithPhoneLimit = (
    accountId: string,
    professionalId: string,
    // The phone is the lock key: required here, never defaulted to "".
    data: BookingData & { clientPhone: string; createdAt?: Date },
    now: Date,
    maxUpcoming: number,
  ) =>
    bookings.insertBooking(
      accountId,
      professionalId,
      data,
      now,
      async (tx: TxType) => {
        await lockPhone(tx, professionalId, data.clientPhone);
        const upcoming = await countUpcomingByPhone(
          tx,
          accountId,
          professionalId,
          data.clientPhone,
          now,
        );
        if (upcoming >= maxUpcoming) throw new PhoneLimitError();
      },
    );

  const findActiveSlotBooking = async (
    accountId: string,
    professionalId: string,
    startsAt: Date,
    serviceId: string,
    clientPhone: string,
    now: Date,
  ) => {
    const [row] = await db
      .select({
        accessToken: Booking.accessToken,
        startsAt: Booking.startsAt,
        endsAt: Booking.endsAt,
      })
      .from(Booking)
      .where(
        and(
          eq(Booking.accountId, accountId),
          eq(Booking.professionalId, professionalId),
          eq(Booking.startsAt, startsAt),
          eq(Booking.serviceId, serviceId),
          eq(Booking.clientPhone, clientPhone),
          eq(Booking.kind, "appointment"),
          or(
            eq(Booking.status, "confirmed"),
            and(
              eq(Booking.status, "pending_deposit"),
              or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, now)),
            ),
          ),
        ),
      )
      .limit(1);
    return row ?? null;
  };

  const findByToken = async (token: string) => {
    const [row] = await db
      .select({
        booking: Booking,
        service: {
          name: Service.name,
          durationMin: Service.durationMin,
          price: Service.price,
        },
        professional: {
          name: Professional.name,
          slug: Professional.slug,
          photoPublicId: Professional.photoPublicId,
          whatsapp: Professional.whatsapp,
        },
        // Outside `professional`: it decides `isDemo` and never reaches the client.
        professionalClerkUserId: Professional.clerkUserId,
        // Only for bookings stored without their own alias (written before 0030).
        transferAlias: Professional.transferAlias,
        timezone: Account.timezone,
        cancellationWindowHours: Account.cancellationWindowHours,
      })
      .from(Booking)
      .innerJoin(
        Professional,
        and(
          eq(Professional.id, Booking.professionalId),
          eq(Professional.accountId, Booking.accountId),
        ),
      )
      .innerJoin(Account, eq(Account.id, Booking.accountId))
      .leftJoin(
        Service,
        and(
          eq(Service.id, Booking.serviceId),
          eq(Service.accountId, Booking.accountId),
        ),
      )
      .where(
        and(eq(Booking.accessToken, token), eq(Booking.kind, "appointment")),
      )
      .limit(1);
    return row ?? null;
  };

  // Only a still-active booking can be cancelled: the status guard makes a
  // concurrent cancel/completion lose cleanly (null) instead of overwriting.
  const changeable = (
    accountId: string,
    professionalId: string,
    id: string,
    now: Date,
    cutoff: Date,
  ) =>
    and(
      eq(Booking.accountId, accountId),
      eq(Booking.professionalId, professionalId),
      eq(Booking.id, id),
      eq(Booking.kind, "appointment"),
      inArray(Booking.status, ["confirmed", "pending_deposit"]),
      gt(Booking.startsAt, now),
      gte(Booking.startsAt, cutoff),
      or(
        eq(Booking.status, "confirmed"),
        isNull(Booking.holdExpiresAt),
        gt(Booking.holdExpiresAt, now),
      ),
    );

  const markCancelledByClient = async (
    accountId: string,
    professionalId: string,
    id: string,
    now: Date,
    cutoff: Date,
  ) => {
    const [row] = await db
      .update(Booking)
      .set({
        status: "cancelled",
        cancelledBy: "client",
        cancelledAt: now,
        updatedAt: now,
      })
      .where(changeable(accountId, professionalId, id, now, cutoff))
      .returning({ id: Booking.id });
    return row ?? null;
  };

  const proofScope = (scope: DepositProofScope) =>
    and(
      eq(Booking.accountId, scope.accountId),
      eq(Booking.professionalId, scope.professionalId),
      eq(Booking.id, scope.id),
      eq(Booking.accessToken, scope.token),
      eq(Booking.kind, "appointment"),
    );

  const readProofTime = async (tx: TxType, scope: DepositProofScope) => {
    if (proofTime) return proofTime();
    // now() is pinned to the transaction start, including any lock wait.
    const [row] = await tx
      .select({
        milliseconds: sql<number>`extract(epoch from clock_timestamp())::double precision * 1000`,
      })
      .from(Booking)
      .where(proofScope(scope));
    if (!row) throw new Error("Locked booking did not return a timestamp");
    return new Date(row.milliseconds);
  };

  const lockProofBooking = async (tx: TxType, scope: DepositProofScope) => {
    const [booking] = await tx
      .select({
        status: Booking.status,
        startsAt: Booking.startsAt,
        endsAt: Booking.endsAt,
        clientPhone: Booking.clientPhone,
        holdExpiresAt: Booking.holdExpiresAt,
        depositProofUploadedAt: Booking.depositProofUploadedAt,
        depositProofPublicId: Booking.depositProofPublicId,
      })
      .from(Booking)
      .where(proofScope(scope))
      .for("update");
    return booking;
  };

  const recordDepositProof = (scope: DepositProofScope, publicId: string) =>
    db.transaction(async (tx) => {
      const booking = await lockProofBooking(tx, scope);
      if (!booking) return null;
      const at = await readProofTime(tx, scope);
      if (
        booking.startsAt <= at ||
        lateDepositState(booking, at) === "expired" ||
        transitionDeposit(depositState(booking), "upload") !== "proof_uploaded"
      )
        return null;

      await tx
        .update(Booking)
        .set({
          depositProofPublicId: publicId,
          depositProofUploadedAt: at,
          holdExpiresAt: null,
          updatedAt: at,
        })
        .where(proofScope(scope));
      return { previousPublicId: booking.depositProofPublicId };
    });

  const recordLateDepositProof = (
    scope: DepositProofScope,
    publicId: string,
    maxUpcoming: number,
  ) =>
    db.transaction(async (tx) => {
      const { accountId, professionalId } = scope;
      await lockBookingSchedule(tx, accountId, professionalId);
      const booking = await lockProofBooking(tx, scope);
      if (!booking) return null;
      if (booking.clientPhone)
        await lockPhone(tx, professionalId, booking.clientPhone);
      const at = await readProofTime(tx, scope);
      const state = lateDepositState(booking, at);
      if (state !== "expired") return null;

      const proof = {
        depositProofPublicId: publicId,
        depositProofUploadedAt: at,
        lateProof: true,
        updatedAt: at,
      };
      const previousPublicId = booking.depositProofPublicId;
      if (booking.startsAt <= at) {
        // The service admits uploads only before the start, so this one crossed it
        // while storing: the client paid, so keep the receipt for staff, never revive.
        await tx
          .update(Booking)
          .set({ ...proof, status: "expired", holdExpiresAt: null })
          .where(proofScope(scope));
        return { previousPublicId, outcome: "started" as const };
      }
      if (booking.clientPhone) {
        const upcoming = await countUpcomingByPhone(
          tx,
          accountId,
          professionalId,
          booking.clientPhone,
          at,
        );
        if (upcoming >= maxUpcoming) {
          // The receipt ends the hold, but stays on the expired booking for staff.
          // Retaining the elapsed deadline is reserved for actual slot conflicts.
          await tx
            .update(Booking)
            .set({ ...proof, status: "expired", holdExpiresAt: null })
            .where(proofScope(scope));
          return { previousPublicId, outcome: "follow_up" as const };
        }
      }
      if (
        transitionDeposit(state, "accept_late_proof") === "proof_uploaded" &&
        !(await hasScheduleException(tx, accountId, professionalId, booking))
      ) {
        try {
          // The exclusion constraint is the final judge. Roll back only the
          // attempted revival so the late receipt can still be saved if taken.
          await tx.transaction(async (savepoint) => {
            await expireOverlappingHolds(
              savepoint,
              accountId,
              professionalId,
              booking,
              at,
            );
            await savepoint
              .update(Booking)
              .set({ ...proof, status: "pending_deposit", holdExpiresAt: null })
              .where(proofScope(scope));
          });
          return { previousPublicId, outcome: "reactivated" as const };
        } catch (error) {
          if (!exclusionViolation(error)) throw error;
        }
      }

      const status = transitionDeposit(state, "record_unrevived_proof");
      if (status !== "expired") return null;
      await tx
        .update(Booking)
        .set({ ...proof, status })
        .where(proofScope(scope));
      return { previousPublicId, outcome: "taken" as const };
    });

  // Reuse insertBooking's transaction and expired-hold cleanup. Releasing the
  // token and cancelling the old row roll back together if the insert fails.
  const replaceBooking = (
    accountId: string,
    professionalId: string,
    id: string,
    data: BookingData,
    now: Date,
    cutoff: Date,
  ) => {
    const replacement: BookingData & { createdAt?: Date } = { ...data };
    return bookings.insertBooking(
      accountId,
      professionalId,
      replacement,
      now,
      async (tx) => {
        // Same lock as create: a replacement never temporarily frees a phone-cap
        // place for a concurrent create, even though it does not increase the count.
        if (data.clientPhone) {
          await lockPhone(tx, professionalId, data.clientPhone);
        }
        const [old] = await tx
          .update(Booking)
          .set({
            status: "cancelled",
            cancelledBy: "client",
            cancelledAt: now,
            updatedAt: now,
            accessToken: null,
            depositProofPublicId: null,
            depositProofUploadedAt: null,
          })
          .where(
            and(
              changeable(accountId, professionalId, id, now, cutoff),
              eq(Booking.accessToken, data.accessToken ?? ""),
              // Do not carry a stale deposit state across the move.
              eq(Booking.status, data.status),
              eq(Booking.payAtVenue, data.payAtVenue ?? false),
              data.depositResolvedAt
                ? eq(Booking.depositResolvedAt, data.depositResolvedAt)
                : isNull(Booking.depositResolvedAt),
              data.depositProofUploadedAt
                ? eq(
                    Booking.depositProofUploadedAt,
                    data.depositProofUploadedAt,
                  )
                : isNull(Booking.depositProofUploadedAt),
              data.depositProofPublicId
                ? eq(Booking.depositProofPublicId, data.depositProofPublicId)
                : isNull(Booking.depositProofPublicId),
            ),
          )
          .returning({
            createdAt: Booking.createdAt,
            depositReminderSentAt: Booking.depositReminderSentAt,
          });
        if (!old) throw new BookingChangedError();
        if (
          data.status === "pending_deposit" &&
          data.holdExpiresAt &&
          !data.depositProofUploadedAt
        ) {
          // Use the locked row's claim so a concurrent cron cannot send twice.
          replacement.createdAt = old.createdAt;
          replacement.depositReminderSentAt = old.depositReminderSentAt;
        }
      },
      async (tx, row) => {
        // The client's day-before reminder follows the booking to its new time.
        await tx
          .update(BookingReminder)
          .set({ bookingId: row.id, updatedAt: now })
          .where(
            and(
              eq(BookingReminder.accountId, accountId),
              eq(BookingReminder.bookingId, id),
            ),
          );
      },
    );
  };

  return {
    listActiveSlugs,
    findProfile,
    listActiveServices,
    insertWithPhoneLimit,
    findActiveSlotBooking,
    findByToken,
    markCancelledByClient,
    recordDepositProof,
    recordLateDepositProof,
    replaceBooking,
    findService: bookings.findService,
    listWeek,
    listPhotos: gallery.list,
    listWeekly: bookings.listWeekly,
    listExceptions: bookings.listExceptions,
    listBookings: bookings.listBookings,
  };
};
export type PublicBookingRepository = ReturnType<
  typeof createPublicBookingRepository
>;
