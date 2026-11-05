import pg from "pg";

import { E2E_DATABASE_URL } from "../test-config";

/**
 * Deletes every app row owned by one Clerk user (the e2e user) so a spec can
 * see the onboarding fresh. Scoped to that account only; children go first
 * because their FKs to `account` are ON DELETE RESTRICT.
 */
export const resetUserData = async (clerkUserId: string): Promise<void> => {
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: string }>(
      "select id from account where owner_clerk_user_id = $1",
      [clerkUserId],
    );
    for (const { id } of rows) {
      for (const table of [
        "booking",
        "schedule_exception",
        "weekly_schedule",
        "service",
        "professional",
      ]) {
        await client.query(`delete from ${table} where account_id = $1`, [id]);
      }
      await client.query("delete from account where id = $1", [id]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
};

/**
 * Gives the e2e user an onboarded individual account (account + professional)
 * without clicking through the wizard, which onboarding.spec.ts already covers.
 * Resets first, so it only ever touches that one user's rows.
 */
export const seedOnboardedBarber = async (
  clerkUserId: string,
): Promise<void> => {
  await resetUserData(clerkUserId);
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: string }>(
      `insert into account (kind, name, owner_clerk_user_id)
       values ('individual', 'Manuel Pérez', $1) returning id`,
      [clerkUserId],
    );
    await client.query(
      `insert into professional (account_id, clerk_user_id, slug, name)
       values ($1, $2, 'e2e-manuel', 'Manuel Pérez')`,
      [rows[0]?.id, clerkUserId],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
};
