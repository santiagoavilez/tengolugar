import { index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, id } from "./_common";
import { Account } from "./account";

export const AgendaCopilotUsage = pgTable(
  "agenda_copilot_usage",
  {
    id: id(),
    accountId: uuid()
      .notNull()
      .references(() => Account.id, { onDelete: "cascade" }),
    model: text().notNull(),
    promptTokens: integer(),
    cachedPromptTokens: integer(),
    completionTokens: integer(),
    createdAt: createdAt(),
  },
  (t) => [
    index("agenda_copilot_usage_account_created_idx").on(
      t.accountId,
      t.createdAt,
    ),
  ],
).enableRLS();
