import type { db as DbClient } from "@acme/db";
import {
  and,
  asc,
  eq,
  gt,
  lt,
  ScheduleException,
  WeeklySchedule,
} from "@acme/db";

type DbType = typeof DbClient;

export interface WeeklyRow {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}
export type ExceptionData = Omit<
  typeof ScheduleException.$inferInsert,
  "id" | "accountId" | "professionalId" | "createdAt" | "updatedAt"
>;

// EVERY query is filtered by accountId AND professionalId (both from ctx):
// a row owned by another barber is simply "not found".
export const createScheduleRepository = (db: DbType) => {
  const weeklyOwned = (accountId: string, professionalId: string) =>
    and(
      eq(WeeklySchedule.accountId, accountId),
      eq(WeeklySchedule.professionalId, professionalId),
    );
  const exceptionOwned = (accountId: string, professionalId: string) =>
    and(
      eq(ScheduleException.accountId, accountId),
      eq(ScheduleException.professionalId, professionalId),
    );

  const listWeekly = (accountId: string, professionalId: string) =>
    db.query.WeeklySchedule.findMany({
      where: weeklyOwned(accountId, professionalId),
      orderBy: [asc(WeeklySchedule.dayOfWeek), asc(WeeklySchedule.startMinute)],
    });

  // Delete + insert in ONE transaction: a failing row keeps the previous week.
  const replaceWeekly = (
    accountId: string,
    professionalId: string,
    rows: WeeklyRow[],
  ) =>
    db.transaction(async (tx) => {
      await tx
        .delete(WeeklySchedule)
        .where(weeklyOwned(accountId, professionalId));
      if (rows.length === 0) return [];
      return tx
        .insert(WeeklySchedule)
        .values(rows.map((r) => ({ ...r, accountId, professionalId })))
        .returning();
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
        exceptionOwned(accountId, professionalId),
        lt(ScheduleException.startsAt, to),
        gt(ScheduleException.endsAt, from),
      ),
      orderBy: asc(ScheduleException.startsAt),
    });

  const insertException = async (
    accountId: string,
    professionalId: string,
    data: ExceptionData,
  ) => {
    const [row] = await db
      .insert(ScheduleException)
      .values({ ...data, accountId, professionalId })
      .returning();
    if (!row) throw new Error("ScheduleException insert returned no row");
    return row;
  };

  const deleteException = async (
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const rows = await db
      .delete(ScheduleException)
      .where(
        and(
          exceptionOwned(accountId, professionalId),
          eq(ScheduleException.id, id),
        ),
      )
      .returning({ id: ScheduleException.id });
    return rows.length > 0;
  };

  return {
    listWeekly,
    replaceWeekly,
    listExceptions,
    insertException,
    deleteException,
  };
};
export type ScheduleRepository = ReturnType<typeof createScheduleRepository>;
