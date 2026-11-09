/**
 * Single source of truth for the e2e suite: port, URLs, database, test user.
 *
 * The e2e database is a SEPARATE database (`turno_barberia_e2e`) inside the
 * throwaway test Postgres container (port 5433, `pnpm db:test:up`). It is
 * never the dev DB (5434), so running e2e cannot wipe local dev data, and it
 * is not the integration-test DB (`turno_barberia_test`), which those tests
 * truncate on their own schedule.
 */

/** Dedicated port: a dev server on 3000 must never be mistaken for the e2e app. */
export const E2E_PORT = 3100;
export const BASE_URL = `http://localhost:${E2E_PORT}`;

/** Bearer the e2e app expects on its cron routes (Vercel's CRON_SECRET). */
export const E2E_CRON_SECRET = "e2e-cron-secret-0123456789";

export const E2E_DB_NAME = "turno_barberia_e2e";
export const E2E_ADMIN_DATABASE_URL =
  "postgres://postgres@localhost:5433/postgres";
export const E2E_DATABASE_URL = `postgres://postgres@localhost:5433/${E2E_DB_NAME}`;

/** The `+clerk_test` suffix makes this a Clerk test address (no real email sent). */
export const E2E_USER_EMAIL = "e2e-barber+clerk_test@example.com";

/** Clerk user id of the e2e user; exported by global setup. */
export const requireE2EUserId = (): string => {
  const id = process.env.E2E_CLERK_USER_ID;
  if (!id) {
    throw new Error(
      "[e2e] Missing E2E_CLERK_USER_ID: global setup exports it after ensuring the Clerk test user.",
    );
  }
  return id;
};
