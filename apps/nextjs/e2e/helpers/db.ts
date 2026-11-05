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
