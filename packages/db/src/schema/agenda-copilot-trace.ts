import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt } from "./_common";
import { Account } from "./account";

/**
 * A masked copy of one metered copilot call, kept 30 days to turn failures
 * into evals. `id` is the usage row's id (no foreign key: that write is best
 * effort); its outcome and resolution live there. Never store raw text here.
 */
export const AgendaCopilotTrace = pgTable(
  "agenda_copilot_trace",
  {
    id: uuid().primaryKey(),
    accountId: uuid()
      .notNull()
      .references(() => Account.id, { onDelete: "cascade" }),
    prompt: text().notNull(),
    calls: jsonb()
      .$type<{ name: string; arguments: string | null }[]>()
      .notNull(),
    promptVersion: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("agenda_copilot_trace_created_idx").on(t.createdAt)],
).enableRLS();
