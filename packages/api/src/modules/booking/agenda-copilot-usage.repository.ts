import type { db as DbClient } from "@acme/db";
import {
  AgendaCopilotUsage,
  and,
  count,
  eq,
  gte,
  inArray,
  lt,
  sql,
} from "@acme/db";

export const createAgendaCopilotUsageRepository = (db: typeof DbClient) => {
  const record = async (entry: typeof AgendaCopilotUsage.$inferInsert) => {
    await db.insert(AgendaCopilotUsage).values(entry);
  };

  const listMonthlyUsage = async (
    accountIds: string[],
    from: Date,
    to: Date,
  ) => {
    if (accountIds.length === 0) return [];

    return db
      .select({
        accountId: AgendaCopilotUsage.accountId,
        calls: count(),
        unresolved:
          sql<number>`count(*) filter (where ${AgendaCopilotUsage.outcome} in ('clarify', 'off_topic', 'failed'))`.mapWith(
            Number,
          ),
        // Cached tokens are a subset of prompt tokens.
        tokens:
          sql<number>`coalesce(sum(${AgendaCopilotUsage.promptTokens}), 0) + coalesce(sum(${AgendaCopilotUsage.completionTokens}), 0)`.mapWith(
            Number,
          ),
      })
      .from(AgendaCopilotUsage)
      .where(
        and(
          inArray(AgendaCopilotUsage.accountId, accountIds),
          gte(AgendaCopilotUsage.createdAt, from),
          lt(AgendaCopilotUsage.createdAt, to),
        ),
      )
      .groupBy(AgendaCopilotUsage.accountId);
  };

  const countCalls = async (accountId: string, from: Date, to: Date) => {
    const [row] = await db
      .select({ calls: count() })
      .from(AgendaCopilotUsage)
      .where(
        and(
          eq(AgendaCopilotUsage.accountId, accountId),
          gte(AgendaCopilotUsage.createdAt, from),
          lt(AgendaCopilotUsage.createdAt, to),
        ),
      );
    return row?.calls ?? 0;
  };

  return { record, listMonthlyUsage, countCalls };
};
