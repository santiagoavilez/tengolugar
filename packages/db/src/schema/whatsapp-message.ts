import { sql } from "drizzle-orm";
import {
  check,
  index,
  numeric,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id } from "./_common";
import { Account } from "./account";
import { Booking } from "./booking";

export const whatsappMessageCategory = pgEnum("whatsapp_message_category", [
  "authentication",
  "utility",
]);

export const whatsappMessageOutcome = pgEnum("whatsapp_message_outcome", [
  "sent",
  "failed",
  "unconfirmed",
]);

export const WhatsAppMessage = pgTable(
  "whatsapp_message",
  {
    id: id(),
    accountId: uuid().references(() => Account.id, { onDelete: "cascade" }),
    bookingId: uuid().references(() => Booking.id, { onDelete: "set null" }),
    template: text().notNull(),
    category: whatsappMessageCategory().notNull(),
    wamid: text(),
    outcome: whatsappMessageOutcome().notNull(),
    phoneLast3: text().notNull(),
    estimatedCostUsd: numeric({ precision: 10, scale: 4 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "whatsapp_message_phone_last3",
      sql`${t.phoneLast3} ~ '^[0-9]{0,3}$'`,
    ),
    index("whatsapp_message_account_created_idx").on(t.accountId, t.createdAt),
  ],
).enableRLS();
