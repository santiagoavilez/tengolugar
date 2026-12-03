import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_common";
import { Account } from "./account";

/** How clients pay the deposit: `off` = bookings confirm on their own. */
export const depositMode = pgEnum("deposit_mode", ["off", "transfer"]);

/** Shared FK column: every account-owned table uses this. */
export const accountIdColumn = () =>
  uuid()
    .notNull()
    .references(() => Account.id, { onDelete: "restrict" });

/**
 * A barber. `slug` is global because the public link is `/{slug}`.
 * `unique(account_id, id)` lets child tables reference the barber with a
 * composite FK, so a row can never point at another account's barber.
 */
export const Professional = pgTable(
  "professional",
  {
    id: id(),
    accountId: accountIdColumn(),
    clerkUserId: text(),
    slug: text().notNull().unique("professional_slug_unique"),
    name: text().notNull(),
    whatsapp: text(),
    /** Cloudinary public id of the profile photo. Nullable: barbers invited by a shop may not have one yet. */
    photoPublicId: text(),
    bio: text(),
    transferAlias: text(),
    /** Whole currency units (ARS has no practical cents). */
    depositAmount: integer(),
    /** Opt-in: only then do bookings wait for a deposit. */
    depositMode: depositMode().notNull().default("off"),
    minLeadMinutes: smallint().notNull().default(30),
    cancellationNote: text(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("professional_account_id_unique").on(t.accountId, t.id),
    unique("professional_account_clerk_user_unique").on(
      t.accountId,
      t.clerkUserId,
    ),
    check("professional_slug_format", sql`${t.slug} ~ '^[a-z0-9-]+$'`),
    // Transfer deposits always have terms to show the client. coalesce: a NULL
    // term would make the check NULL, and Postgres accepts a NULL check.
    check(
      "professional_deposit_transfer_terms",
      sql`${t.depositMode} <> 'transfer' OR (coalesce(${t.depositAmount}, 0) > 0 AND length(btrim(coalesce(${t.transferAlias}, ''))) > 0)`,
    ),
  ],
).enableRLS();

/**
 * Composite FK `(account_id, professional_id) -> professional(account_id, id)`:
 * the database rejects a row whose account differs from its barber's account.
 */
export const professionalFk = (
  name: string,
  t: { accountId: AnyPgColumn; professionalId: AnyPgColumn },
) =>
  foreignKey({
    name,
    columns: [t.accountId, t.professionalId],
    foreignColumns: [Professional.accountId, Professional.id],
  }).onDelete("restrict");

/** A service one barber offers, with that barber's own duration and price. */
export const Service = pgTable(
  "service",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    name: text().notNull(),
    durationMin: smallint().notNull(),
    /** Whole currency units. */
    price: integer().notNull(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("service_professional_fk", t),
    // Lets booking reference (professional_id, id): a booking's service must be its barber's.
    unique("service_professional_id_unique").on(t.professionalId, t.id),
    check("service_duration_positive", sql`${t.durationMin} > 0`),
    check("service_price_non_negative", sql`${t.price} >= 0`),
  ],
).enableRLS();
