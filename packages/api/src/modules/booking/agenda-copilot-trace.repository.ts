import type { db as DbClient } from "@acme/db";
import { AgendaCopilotTrace, lt } from "@acme/db";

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

  return { record, deleteBefore };
};
