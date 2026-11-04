import { fileURLToPath } from "node:url";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import * as schema from "../schema";
import { Booking, Professional, Tenant } from "../schema";
import { assertLocalTestUrl } from "./guard";

const DEFAULT_URL =
  "postgres://postgres:postgres@localhost:5433/turno_barberia_test";
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../migrations", import.meta.url),
);

let pool: Pool | undefined;
let db: NodePgDatabase<typeof schema> | undefined;

/** Pool of up to 10 connections: parallel queries use separate sessions. */
export function testDb() {
  if (!db) {
    const url = assertLocalTestUrl(
      process.env.TEST_DATABASE_URL ?? DEFAULT_URL,
    );
    pool = new Pool({ connectionString: url, max: 10 });
    db = drizzle({ client: pool, schema, casing: "snake_case" });
  }
  return db;
}

/** Wipes the database and applies the REAL migrations, as production gets them. */
export async function setupTestDb() {
  const d = testDb();
  await d.execute(
    "DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;",
  );
  await migrate(d, { migrationsFolder: MIGRATIONS_FOLDER });
}

export async function truncateAll() {
  await testDb().execute(
    "TRUNCATE booking, schedule_exception, weekly_schedule, professional_service, resource, service, professional, tenant RESTART IDENTITY CASCADE",
  );
}

export async function closeTestDb() {
  await pool?.end();
  pool = undefined;
  db = undefined;
}

/** SQLSTATE of a pg error, looking through Drizzle's error wrapper if any. */
export function pgErrorCode(e: unknown): string | undefined {
  const err = e as { code?: string; cause?: { code?: string } };
  return err.code ?? err.cause?.code;
}

export async function seedTenant(slug = "shop") {
  const [row] = await testDb()
    .insert(Tenant)
    .values({ clerkOrgId: `org_${slug}`, slug, name: slug })
    .returning();
  if (!row) throw new Error("seedTenant failed");
  return row;
}

export async function seedProfessional(tenantId: string, slug = "barber") {
  const [row] = await testDb()
    .insert(Professional)
    .values({ tenantId, slug, name: slug })
    .returning();
  if (!row) throw new Error("seedProfessional failed");
  return row;
}

export async function seedBooking(
  tenantId: string,
  professionalId: string,
  over: Partial<typeof Booking.$inferInsert> & {
    startsAt: Date;
    endsAt: Date;
  },
) {
  const [row] = await testDb()
    .insert(Booking)
    .values({
      tenantId,
      professionalId,
      kind: "appointment",
      status: "confirmed",
      ...over,
    })
    .returning();
  if (!row) throw new Error("seedBooking failed");
  return row;
}
