import { sql } from "drizzle-orm";
import { check, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_common";
import { accountIdColumn, professionalFk } from "./catalog";

/** One private note per barber and booking client identity (digits, or name:lower-trimmed name). */
export const ClientNote = pgTable(
  "client_note",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    clientKey: text().notNull(),
    note: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("client_note_professional_fk", t),
    unique("client_note_professional_client_key").on(
      t.professionalId,
      t.clientKey,
    ),
    check("client_note_length", sql`char_length(${t.note}) <= 1000`),
  ],
).enableRLS();
