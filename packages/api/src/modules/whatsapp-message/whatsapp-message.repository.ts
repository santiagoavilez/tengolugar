import type { db as DbClient } from "@acme/db";
import {
  and,
  count,
  eq,
  gte,
  inArray,
  lt,
  sum,
  WhatsAppMessage,
} from "@acme/db";

export const createWhatsAppMessageRepository = (db: typeof DbClient) => {
  const record = async (entry: typeof WhatsAppMessage.$inferInsert) => {
    await db.insert(WhatsAppMessage).values(entry);
  };

  const listMonthlyCosts = async (
    accountIds: string[],
    from: Date,
    to: Date,
  ) => {
    if (accountIds.length === 0) return [];

    return db
      .select({
        accountId: WhatsAppMessage.accountId,
        messages: count(),
        estimatedUsd: sum(WhatsAppMessage.estimatedCostUsd).mapWith(Number),
      })
      .from(WhatsAppMessage)
      .where(
        and(
          inArray(WhatsAppMessage.accountId, accountIds),
          gte(WhatsAppMessage.createdAt, from),
          lt(WhatsAppMessage.createdAt, to),
          inArray(WhatsAppMessage.outcome, ["sent", "unconfirmed"]),
        ),
      )
      .groupBy(WhatsAppMessage.accountId);
  };

  /** Messages Meta accepted or may have delivered for one account in [from, to), every template. */
  const countSent = async (accountId: string, from: Date, to: Date) => {
    const [row] = await db
      .select({ messages: count() })
      .from(WhatsAppMessage)
      .where(
        and(
          eq(WhatsAppMessage.accountId, accountId),
          gte(WhatsAppMessage.createdAt, from),
          lt(WhatsAppMessage.createdAt, to),
          inArray(WhatsAppMessage.outcome, ["sent", "unconfirmed"]),
        ),
      );
    return row?.messages ?? 0;
  };

  return { record, listMonthlyCosts, countSent };
};
