import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sql } from "../../index";
import { closeTestDb, setupTestDb, testDb } from "../../testing";

// TEN-003: the app role bypasses RLS, so isolation is enforced by the
// repositories. RLS with no policies is the shield against the Supabase Data
// API roles; a table created later without it must fail here.
describe("row level security (real migrations)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);

  it("is enabled on every public table", async () => {
    const result = await testDb().execute<{ table_name: string }>(sql`
      select c.relname as table_name
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
      order by 1`);
    // node-postgres answers { rows }, postgres.js an array.
    const rows = (Array.isArray(result) ? result : result.rows) as {
      table_name: string;
    }[];
    expect(rows.map((r) => r.table_name)).toEqual([]);
  });
});
