import { pgTable, smallint, text } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_common";

/** One row per business. Maps 1:1 to a Clerk organization. */
export const Tenant = pgTable("tenant", {
  id: id(),
  clerkOrgId: text().notNull().unique("tenant_clerk_org_id_unique"),
  slug: text().notNull().unique("tenant_slug_unique"),
  name: text().notNull(),
  timezone: text().notNull().default("America/Argentina/Buenos_Aires"),
  slotStepMin: smallint().notNull().default(30),
  holdMinutes: smallint().notNull().default(30),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
