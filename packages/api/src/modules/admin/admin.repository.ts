import type { db as DbClient } from "@acme/db";
import { Account, and, Booking, eq, gte, Professional, sql } from "@acme/db";

type DbType = typeof DbClient;

/**
 * The back office's reads and writes. Unlike every other repository it spans
 * ALL accounts on purpose: only `adminProcedure` reaches it.
 */
export const createAdminRepository = (db: DbType) => {
  /** Every account, newest first, with its bookings created since `since`. */
  const listAccounts = (since: Date) =>
    db
      .select({
        id: Account.id,
        kind: Account.kind,
        name: Account.name,
        ownerClerkUserId: Account.ownerClerkUserId,
        // An individual account has one barber; a shop shows its first link.
        whatsapp: sql<string | null>`min(${Professional.whatsapp})`,
        slug: sql<string | null>`min(${Professional.slug})`,
        createdAt: Account.createdAt,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
        plan: Account.plan,
        bookings7d: sql<number>`count(distinct ${Booking.id})`.mapWith(Number),
        // `createdBy` is null only for bookings the client made from the link.
        linkBookings7d:
          sql<number>`count(distinct ${Booking.id}) filter (where ${Booking.createdBy} is null)`.mapWith(
            Number,
          ),
      })
      .from(Account)
      .leftJoin(Professional, eq(Professional.accountId, Account.id))
      .leftJoin(
        Booking,
        and(
          eq(Booking.accountId, Account.id),
          eq(Booking.kind, "appointment"),
          gte(Booking.createdAt, since),
        ),
      )
      .groupBy(Account.id)
      .orderBy(sql`${Account.createdAt} desc`);

  /**
   * "+30 días": `days` from the later of now and the current end, and paying.
   * One UPDATE, so two extensions at once both count (the row lock orders them).
   */
  const extendAccess = async (accountId: string, days: number) => {
    const [row] = await db
      .update(Account)
      .set({
        accessStatus: "active",
        accessUntil: sql`greatest(now(), ${Account.accessUntil}) + make_interval(days => ${days}::int)`,
        updatedAt: new Date(),
      })
      .where(eq(Account.id, accountId))
      .returning({
        id: Account.id,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
      });
    return row ?? null;
  };

  const updateAccess = async (
    accountId: string,
    data: Partial<
      Pick<typeof Account.$inferInsert, "accessStatus" | "accessUntil" | "plan">
    >,
  ) => {
    const [row] = await db
      .update(Account)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(Account.id, accountId))
      .returning({
        id: Account.id,
        accessStatus: Account.accessStatus,
        accessUntil: Account.accessUntil,
        plan: Account.plan,
      });
    return row ?? null;
  };

  return { listAccounts, extendAccess, updateAccess };
};

export type AdminRepository = ReturnType<typeof createAdminRepository>;
