import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id } from "./_common";
import { Account } from "./account";

/** What the professional got back; "clarify", "off_topic" and "failed" were not resolved. */
export const agendaCopilotOutcome = pgEnum("agenda_copilot_outcome", [
  "schedule",
  "proposal",
  "day_log",
  "clarify",
  "off_topic",
  "failed",
]);

/**
 * What the professional did with a card the copilot proposed: "edited" means
 * they changed the model's rows before confirming. Null: no card, or the
 * conversation was left with the card open.
 */
export const agendaCopilotResolution = pgEnum("agenda_copilot_resolution", [
  "confirmed",
  "edited",
  "cancelled",
  "replaced",
]);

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
    // Null on rows recorded before outcomes were tracked.
    outcome: agendaCopilotOutcome(),
    resolution: agendaCopilotResolution(),
    // True only when the writer returns usageId, so a card can report how it
    // ended; older rows and older deployments count out of the discard rate.
    tracked: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("agenda_copilot_usage_account_created_idx").on(
      t.accountId,
      t.createdAt,
    ),
  ],
).enableRLS();
