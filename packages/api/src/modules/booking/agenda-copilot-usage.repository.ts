import type { db as DbClient } from "@acme/db";
import {
  AgendaCopilotUsage,
  and,
  count,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  sql,
} from "@acme/db";

const { promptTokens, cachedPromptTokens, completionTokens } =
  AgendaCopilotUsage;
const cached = sql`least(coalesce(${cachedPromptTokens}, 0), coalesce(${promptTokens}, 0))`;
// A row without a cost (written before 0041, or by the previous deploy while
// it is still live after migrating) is priced from its tokens at the default
// prices, like migration 0042, so the caps never skip it.
const rowCost = sql`coalesce(${AgendaCopilotUsage.costUsd}, ((coalesce(${promptTokens}, 0) - ${cached}) * 0.10 + ${cached} * 0.01 + coalesce(${completionTokens}, 0) * 0.50) / 1000000)`;
const costSum = sql<number>`coalesce(sum(${rowCost}), 0)`.mapWith(Number);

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
        // Only cards that could report how they ended.
        cards:
          sql<number>`count(*) filter (where ${AgendaCopilotUsage.outcome} in ('proposal', 'day_log') and ${AgendaCopilotUsage.tracked})`.mapWith(
            Number,
          ),
        // A card cancelled, asked again over, or corrected before confirming.
        discarded:
          sql<number>`count(*) filter (where ${AgendaCopilotUsage.resolution} in ('cancelled', 'replaced', 'edited'))`.mapWith(
            Number,
          ),
        // Cached tokens are a subset of prompt tokens.
        tokens:
          sql<number>`coalesce(sum(${AgendaCopilotUsage.promptTokens}), 0) + coalesce(sum(${AgendaCopilotUsage.completionTokens}), 0)`.mapWith(
            Number,
          ),
        costUsd: costSum,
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

  /** One professional's rows in [from, to), within its account. */
  const ofProfessional = (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) =>
    and(
      eq(AgendaCopilotUsage.accountId, accountId),
      eq(AgendaCopilotUsage.professionalId, professionalId),
      gte(AgendaCopilotUsage.createdAt, from),
      lt(AgendaCopilotUsage.createdAt, to),
    );

  const countCalls = async (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) => {
    const [row] = await db
      .select({ calls: count() })
      .from(AgendaCopilotUsage)
      .where(ofProfessional(accountId, professionalId, from, to));
    return row?.calls ?? 0;
  };

  const costOf = async (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) => {
    const [row] = await db
      .select({ costUsd: costSum })
      .from(AgendaCopilotUsage)
      .where(ofProfessional(accountId, professionalId, from, to));
    return row?.costUsd ?? 0;
  };

  /**
   * Cost of every account in [from, to), for the global monthly budget: the
   * one cross-account read here, on purpose (a single number, no rows).
   */
  const totalCost = async (from: Date, to: Date) => {
    const [row] = await db
      .select({ costUsd: costSum })
      .from(AgendaCopilotUsage)
      .where(
        and(
          gte(AgendaCopilotUsage.createdAt, from),
          lt(AgendaCopilotUsage.createdAt, to),
        ),
      );
    return row?.costUsd ?? 0;
  };

  /** First resolution wins, and only on the account's own card rows. */
  const resolve = async (
    accountId: string,
    usageId: string,
    resolution: NonNullable<
      (typeof AgendaCopilotUsage.$inferSelect)["resolution"]
    >,
  ) => {
    await db
      .update(AgendaCopilotUsage)
      .set({ resolution })
      .where(
        and(
          eq(AgendaCopilotUsage.id, usageId),
          eq(AgendaCopilotUsage.accountId, accountId),
          inArray(AgendaCopilotUsage.outcome, ["proposal", "day_log"]),
          isNull(AgendaCopilotUsage.resolution),
        ),
      );
  };

  return { record, listMonthlyUsage, countCalls, costOf, totalCost, resolve };
};
