import type { db as DbClient } from "@acme/db";
import {
  AgendaCopilotTrace,
  AgendaCopilotUsage,
  and,
  asc,
  eq,
  gte,
  inArray,
  lt,
  or,
} from "@acme/db";

export const createAgendaCopilotTraceRepository = (db: typeof DbClient) => {
  /** The entry arrives masked: this layer never sees raw text. */
  const record = async (entry: typeof AgendaCopilotTrace.$inferInsert) => {
    await db.insert(AgendaCopilotTrace).values(entry);
  };

  /** Retention: a cross-account purge, run only by the cron. */
  const deleteBefore = async (cutoff: Date) =>
    (
      await db
        .delete(AgendaCopilotTrace)
        .where(lt(AgendaCopilotTrace.createdAt, cutoff))
        .returning({ id: AgendaCopilotTrace.id })
    ).length;

  /**
   * Evals: traces the copilot did not resolve, or whose card the professional
   * discarded, across accounts. Run only by `pnpm copilot:export-traces`.
   */
  const listForReview = (since: Date) =>
    db
      .select({
        id: AgendaCopilotTrace.id,
        prompt: AgendaCopilotTrace.prompt,
        calls: AgendaCopilotTrace.calls,
        promptVersion: AgendaCopilotTrace.promptVersion,
        createdAt: AgendaCopilotTrace.createdAt,
        outcome: AgendaCopilotUsage.outcome,
        resolution: AgendaCopilotUsage.resolution,
      })
      .from(AgendaCopilotTrace)
      .innerJoin(
        AgendaCopilotUsage,
        eq(AgendaCopilotUsage.id, AgendaCopilotTrace.id),
      )
      .where(
        and(
          gte(AgendaCopilotTrace.createdAt, since),
          or(
            inArray(AgendaCopilotUsage.outcome, [
              "clarify",
              "off_topic",
              "failed",
            ]),
            inArray(AgendaCopilotUsage.resolution, [
              "cancelled",
              "replaced",
              "edited",
            ]),
          ),
        ),
      )
      .orderBy(asc(AgendaCopilotTrace.createdAt));

  return { record, deleteBefore, listForReview };
};
