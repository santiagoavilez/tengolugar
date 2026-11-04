import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgTable,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_common";
import { Tenant } from "./tenant";

/** Shared FK column: every tenant-scoped table uses this. */
export const tenantIdColumn = () =>
  uuid()
    .notNull()
    .references(() => Tenant.id, { onDelete: "restrict" });

export const Professional = pgTable(
  "professional",
  {
    id: id(),
    tenantId: tenantIdColumn(),
    clerkUserId: text(),
    slug: text().notNull(),
    name: text().notNull(),
    whatsapp: text(),
    transferAlias: text(),
    /** Whole currency units (ARS has no practical cents). */
    depositAmount: integer(),
    minLeadMinutes: smallint().notNull().default(30),
    cancellationNote: text(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("professional_tenant_slug_unique").on(t.tenantId, t.slug),
    unique("professional_tenant_clerk_user_unique").on(
      t.tenantId,
      t.clerkUserId,
    ),
  ],
);

export const Service = pgTable("service", {
  id: id(),
  tenantId: tenantIdColumn(),
  name: text().notNull(),
  isActive: boolean().notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const ProfessionalService = pgTable(
  "professional_service",
  {
    id: id(),
    tenantId: tenantIdColumn(),
    professionalId: uuid()
      .notNull()
      .references(() => Professional.id, { onDelete: "restrict" }),
    serviceId: uuid()
      .notNull()
      .references(() => Service.id, { onDelete: "restrict" }),
    durationMin: smallint().notNull(),
    /** Whole currency units. */
    price: integer().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("professional_service_pair_unique").on(
      t.professionalId,
      t.serviceId,
    ),
    check("professional_service_duration_positive", sql`${t.durationMin} > 0`),
    check("professional_service_price_non_negative", sql`${t.price} >= 0`),
  ],
);

/** Unused in v1 (chairs/rooms); kept so bookings can reference it later. */
export const Resource = pgTable("resource", {
  id: id(),
  tenantId: tenantIdColumn(),
  name: text().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
