import { sql } from "drizzle-orm";
import {
  check,
  pgEnum,
  pgTable,
  smallint,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";

export const accountKind = pgEnum("account_kind", ["individual", "shop"]);

/** Set by hand from /admin: payments are cash or transfer, outside the app. */
export const accessStatus = pgEnum("access_status", [
  "trial",
  "active",
  "suspended",
]);

/**
 * Tenant and billing unit. Everything else belongs to an account.
 * - `individual`: one self-employed barber who pays for themselves; the shop
 *   where they work is only location text.
 * - `shop`: an owner's Clerk organization that adds barbers (billed per active
 *   barber). Only the data model exists in Phase 1.
 */
export const Account = pgTable(
  "account",
  {
    id: id(),
    kind: accountKind().notNull(),
    name: text().notNull(),
    /** Set for `shop` accounts: the owner's Clerk organization. */
    clerkOrgId: text().unique("account_clerk_org_id_unique"),
    /** Set for `individual` accounts: the barber's Clerk user. */
    ownerClerkUserId: text(),
    timezone: text().notNull().default("America/Argentina/Buenos_Aires"),
    slotStepMin: smallint().notNull().default(30),
    holdMinutes: smallint().notNull().default(30),
    cancellationWindowHours: smallint().notNull().default(0),
    locationName: text(),
    locationAddress: text(),
    city: text(),
    province: text(),
    accessStatus: accessStatus().notNull().default("trial"),
    /** Paid (or trial) until here; see `getAccessState` for the grace days. */
    accessUntil: timestamptz()
      .notNull()
      .default(sql`now() + interval '30 days'`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "account_cancellation_window_nonnegative",
      sql`${t.cancellationWindowHours} >= 0`,
    ),
    check(
      "account_shop_has_org",
      sql`${t.kind} <> 'shop' or ${t.clerkOrgId} is not null`,
    ),
    check(
      "account_individual_has_owner",
      sql`${t.kind} <> 'individual' or ${t.ownerClerkUserId} is not null`,
    ),
    uniqueIndex("account_individual_owner_unique")
      .on(t.ownerClerkUserId)
      .where(sql`${t.kind} = 'individual'`),
  ],
).enableRLS();
