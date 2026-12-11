import type { db as DbClient } from "@acme/db";
import { AgendaCopilotTrace } from "@acme/db";

export const createAgendaCopilotTraceRepository = (db: typeof DbClient) => {
  /** The entry arrives masked: this layer never sees raw text. */
  const record = async (entry: typeof AgendaCopilotTrace.$inferInsert) => {
    await db.insert(AgendaCopilotTrace).values(entry);
  };

  return { record };
};
