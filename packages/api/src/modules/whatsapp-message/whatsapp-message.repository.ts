import type { db as DbClient } from "@acme/db";
import { and, count, gte, inArray, lt, sum, WhatsAppMessage } from "@acme/db";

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

  return { record, listMonthlyCosts };
};
