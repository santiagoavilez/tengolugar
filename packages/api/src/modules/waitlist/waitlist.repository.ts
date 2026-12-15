import type { db as DbClient } from "@acme/db";
import {
  Account,
  and,
  Booking,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  notExists,
  or,
  Professional,
  sql,
  WaitlistEntry,
  WaitlistNotice,
} from "@acme/db";

import type { PushDevice } from "../../lib/web-push-sender";

type DbType = typeof DbClient;

const OPEN = ["active", "notified"] as const;

export interface NewWaitlistEntry {
  accountId: string;
  professionalId: string;
  clientName: string;
  clientPhone: string;
  preferredDate: string | null;
  preferredBand: "morning" | "afternoon" | "any";
  device: PushDevice | null;
  expiresAt: Date;
}

export const createWaitlistRepository = (db: DbType) => {
  /** The barber behind a public link, with what a notice needs. */
  const findProfile = async (slug: string) => {
    const [row] = await db
      .select({
        accountId: Professional.accountId,
        professionalId: Professional.id,
        name: Professional.name,
        slug: Professional.slug,
        timezone: Account.timezone,
        clerkUserId: Professional.clerkUserId,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
        plan: Account.plan,
      })
      .from(Professional)
      .innerJoin(Account, eq(Account.id, Professional.accountId))
      .where(eq(Professional.slug, slug))
      .limit(1);
    return row ?? null;
  };

  const findProfessional = async (
    accountId: string,
    professionalId: string,
  ) => {
    const [row] = await db
      .select({
        name: Professional.name,
        slug: Professional.slug,
        timezone: Account.timezone,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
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

  /** One open entry per phone and barber: joining again replaces it. */
  const upsertEntry = async (entry: NewWaitlistEntry) => {
    const { device, ...data } = entry;
    const values = {
      ...data,
      status: "active" as const,
      endpoint: device?.endpoint ?? null,
      p256dh: device?.p256dh ?? null,
      auth: device?.auth ?? null,
    };
    const [row] = await db
      .insert(WaitlistEntry)
      .values(values)
      .onConflictDoUpdate({
        target: [WaitlistEntry.professionalId, WaitlistEntry.clientPhone],
        targetWhere: sql`${WaitlistEntry.status} IN ('active', 'notified')`,
        set: { ...values, updatedAt: new Date() },
      })
      .returning({ id: WaitlistEntry.id });
    return row ?? null;
  };

  /** Open, unexpired entries of the barber that want this local day. */
  const listOpen = (
    accountId: string,
    professionalId: string,
    date: string,
    now: Date,
  ) =>
    db
      .select({
        id: WaitlistEntry.id,
        clientName: WaitlistEntry.clientName,
        clientPhone: WaitlistEntry.clientPhone,
        preferredBand: WaitlistEntry.preferredBand,
        endpoint: WaitlistEntry.endpoint,
        p256dh: WaitlistEntry.p256dh,
        auth: WaitlistEntry.auth,
      })
      .from(WaitlistEntry)
      .where(
        and(
          eq(WaitlistEntry.accountId, accountId),
          eq(WaitlistEntry.professionalId, professionalId),
          inArray(WaitlistEntry.status, [...OPEN]),
          gt(WaitlistEntry.expiresAt, now),
          or(
            isNull(WaitlistEntry.preferredDate),
            eq(WaitlistEntry.preferredDate, date),
          ),
        ),
      );

  /**
   * Records that the entry heard about this slot: true only for the first
   * caller (the unique pair is the claim), so nobody is told twice.
   */
  const claimNotice = (
    accountId: string,
    entryId: string,
    startsAt: Date,
    channel: "push" | "whatsapp_manual",
    at: Date,
  ) =>
    db.transaction(async (tx) => {
      const claimed = await tx
        .insert(WaitlistNotice)
        .values({ accountId, entryId, startsAt, channel })
        .onConflictDoNothing()
        .returning({ id: WaitlistNotice.id });
      if (claimed.length === 0) return false;
      await tx
        .update(WaitlistEntry)
        .set({ status: "notified", notifiedAt: at })
        .where(
          and(
            eq(WaitlistEntry.id, entryId),
            inArray(WaitlistEntry.status, [...OPEN]),
          ),
        );
      return true;
    });

  /**
   * A push that failed: undo its notice and forget the device, together, so
   * the barber's WhatsApp list offers this slot to the client instead.
   */
  const releasePush = (entryId: string, startsAt: Date) =>
    db.transaction(async (tx) => {
      await tx
        .delete(WaitlistNotice)
        .where(
          and(
            eq(WaitlistNotice.entryId, entryId),
            eq(WaitlistNotice.startsAt, startsAt),
            eq(WaitlistNotice.channel, "push"),
          ),
        );
      await tx
        .update(WaitlistEntry)
        .set({ endpoint: null, p256dh: null, auth: null })
        .where(eq(WaitlistEntry.id, entryId));
    });

  /**
   * Cancelled appointments of the barber that start after `from` and whose
   * start is still free (no live booking covers it): the slots to offer.
   */
  const listFreedSlots = (
    accountId: string,
    professionalId: string,
    from: Date,
    now: Date,
  ) => {
    const live = db
      .select({ id: Booking.id })
      .from(Booking)
      .where(
        and(
          eq(Booking.professionalId, professionalId),
          or(
            eq(Booking.status, "confirmed"),
            and(
              eq(Booking.status, "pending_deposit"),
              or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, now)),
            ),
          ),
          sql`${Booking.startsAt} < cancelled.ends_at`,
          sql`${Booking.endsAt} > cancelled.starts_at`,
        ),
      );
    return db
      .selectDistinct({ startsAt: sql<Date>`cancelled.starts_at` })
      .from(sql`${Booking} AS cancelled`)
      .where(
        and(
          sql`cancelled.account_id = ${accountId}`,
          sql`cancelled.professional_id = ${professionalId}`,
          sql`cancelled.kind = 'appointment'`,
          sql`cancelled.status = 'cancelled'`,
          sql`cancelled.starts_at > ${from.toISOString()}::timestamptz`,
          notExists(live),
        ),
      )
      .then((rows) => rows.map((r) => ({ startsAt: new Date(r.startsAt) })));
  };

  /**
   * A live booking (confirmed, or an unpaid hold still running) covers this start:
   * the slot was taken again between the cancellation and the notice.
   */
  const isSlotTaken = async (
    accountId: string,
    professionalId: string,
    startsAt: Date,
    now: Date,
  ) => {
    const [row] = await db
      .select({ id: Booking.id })
      .from(Booking)
      .where(
        and(
          eq(Booking.accountId, accountId),
          eq(Booking.professionalId, professionalId),
          lte(Booking.startsAt, startsAt),
          gt(Booking.endsAt, startsAt),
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
    return row !== undefined;
  };

  /** Entries without push already told (by the barber) about these slots. */
  const listNotices = (accountId: string, entryIds: string[]) =>
    entryIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            entryId: WaitlistNotice.entryId,
            startsAt: WaitlistNotice.startsAt,
          })
          .from(WaitlistNotice)
          .where(
            and(
              eq(WaitlistNotice.accountId, accountId),
              inArray(WaitlistNotice.entryId, entryIds),
            ),
          );

  /** The open entries of the barber without a push device. */
  const listOpenWithoutPush = (
    accountId: string,
    professionalId: string,
    now: Date,
  ) =>
    db
      .select({
        id: WaitlistEntry.id,
        clientName: WaitlistEntry.clientName,
        clientPhone: WaitlistEntry.clientPhone,
        preferredDate: WaitlistEntry.preferredDate,
        preferredBand: WaitlistEntry.preferredBand,
      })
      .from(WaitlistEntry)
      .where(
        and(
          eq(WaitlistEntry.accountId, accountId),
          eq(WaitlistEntry.professionalId, professionalId),
          inArray(WaitlistEntry.status, [...OPEN]),
          gt(WaitlistEntry.expiresAt, now),
          isNull(WaitlistEntry.endpoint),
        ),
      );

  /** An open entry of that phone exists (joining would replace it). */
  const hasOpenEntryForPhone = async (
    accountId: string,
    professionalId: string,
    clientPhone: string,
  ) => {
    const [row] = await db
      .select({ id: WaitlistEntry.id })
      .from(WaitlistEntry)
      .where(
        and(
          eq(WaitlistEntry.accountId, accountId),
          eq(WaitlistEntry.professionalId, professionalId),
          eq(WaitlistEntry.clientPhone, clientPhone),
          inArray(WaitlistEntry.status, [...OPEN]),
        ),
      )
      .limit(1);
    return !!row;
  };

  const findOpenEntry = async (
    accountId: string,
    professionalId: string,
    entryId: string,
  ) => {
    const [row] = await db
      .select({ id: WaitlistEntry.id })
      .from(WaitlistEntry)
      .where(
        and(
          eq(WaitlistEntry.id, entryId),
          eq(WaitlistEntry.accountId, accountId),
          eq(WaitlistEntry.professionalId, professionalId),
          inArray(WaitlistEntry.status, [...OPEN]),
        ),
      )
      .limit(1);
    return row ?? null;
  };

  /** The person booked with the barber: their open entry is done. */
  const markBooked = async (
    professionalId: string,
    phone: string,
    accountId?: string,
  ) => {
    await db
      .update(WaitlistEntry)
      .set({ status: "booked" })
      .where(
        and(
          eq(WaitlistEntry.professionalId, professionalId),
          eq(
            WaitlistEntry.accountId,
            // The older manual-booking hook only supplies the professional ID.
            accountId ??
              sql`(select ${Professional.accountId} from ${Professional} where ${Professional.id} = ${professionalId})`,
          ),
          eq(WaitlistEntry.clientPhone, phone),
          inArray(WaitlistEntry.status, [...OPEN]),
        ),
      );
  };

  /** Every open entry whose day has passed (or whose 7 days ran out). */
  const expireDue = async (now: Date) => {
    const rows = await db
      .update(WaitlistEntry)
      .set({ status: "expired" })
      .where(
        and(
          inArray(WaitlistEntry.status, [...OPEN]),
          lte(WaitlistEntry.expiresAt, now),
        ),
      )
      .returning({ id: WaitlistEntry.id });
    return rows.length;
  };

  return {
    isSlotTaken,
    findProfile,
    findProfessional,
    upsertEntry,
    listOpen,
    claimNotice,
    releasePush,
    listFreedSlots,
    listNotices,
    listOpenWithoutPush,
    findOpenEntry,
    hasOpenEntryForPhone,
    markBooked,
    expireDue,
  };
};
export type WaitlistRepository = ReturnType<typeof createWaitlistRepository>;
