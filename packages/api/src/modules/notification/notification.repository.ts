import type { db as DbClient } from "@acme/db";
import { and, count, eq, isNull, Notification, sql } from "@acme/db";

type DbType = typeof DbClient;

export const createNotificationRepository = (db: DbType) => {
  const ofBarber = (accountId: string, professionalId: string) =>
    and(
      eq(Notification.accountId, accountId),
      eq(Notification.professionalId, professionalId),
    );

  const insert = async (data: typeof Notification.$inferInsert) => {
    await db.insert(Notification).values(data);
  };

  /**
   * Newest first, after the `cursor` row when given. The order spells out
   * NULLS LAST to match the index, or Postgres adds a sort step. A cursor of
   * another barber finds no row, so the comparison is null and nothing leaks.
   */
  const listPageQuery = (
    accountId: string,
    professionalId: string,
    cursor: string | undefined,
    take: number,
  ) =>
    db
      .select()
      .from(Notification)
      .where(
        and(
          ofBarber(accountId, professionalId),
          cursor
            ? sql`(${Notification.createdAt}, ${Notification.id}) < (
                select c.created_at, c.id from notification c
                where c.id = ${cursor}
                  and c.account_id = ${accountId}
                  and c.professional_id = ${professionalId})`
            : undefined,
        ),
      )
      .orderBy(
        sql`${Notification.createdAt} desc nulls last`,
        sql`${Notification.id} desc nulls last`,
      )
      .limit(take);

  const listPage = (
    accountId: string,
    professionalId: string,
    cursor: string | undefined,
    take: number,
  ) => listPageQuery(accountId, professionalId, cursor, take);

  /** count(*) on the partial unread index, not the rows themselves. */
  const countUnread = async (accountId: string, professionalId: string) => {
    const [row] = await db
      .select({ n: count() })
      .from(Notification)
      .where(
        and(ofBarber(accountId, professionalId), isNull(Notification.readAt)),
      );
    return row?.n ?? 0;
  };

  /** One scoped UPDATE; an already read notice keeps its first read time. */
  const markRead = async (
    accountId: string,
    professionalId: string,
    id: string,
    at: Date,
  ) => {
    await db
      .update(Notification)
      .set({ readAt: at })
      .where(
        and(
          ofBarber(accountId, professionalId),
          eq(Notification.id, id),
          isNull(Notification.readAt),
        ),
      );
  };

  const markAllRead = async (
    accountId: string,
    professionalId: string,
    at: Date,
  ) => {
    await db
      .update(Notification)
      .set({ readAt: at })
      .where(
        and(ofBarber(accountId, professionalId), isNull(Notification.readAt)),
      );
  };

  return {
    insert,
    listPageQuery,
    listPage,
    countUnread,
    markRead,
    markAllRead,
  };
};
export type NotificationRepository = ReturnType<
  typeof createNotificationRepository
>;
