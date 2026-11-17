import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { describeError, runMigrations } from "../../migrate";
import { assertLocalTestUrl } from "../../testing/guard";

const DB_NAME = "migrate_runner_test";
const adminUrl = assertLocalTestUrl(
  process.env.TEST_DATABASE_URL ??
    "postgres://postgres:postgres@localhost:5433/turno_barberia_test",
);
// A separate database, so the shared one other integration files use is untouched.
const url = new URL(adminUrl);
url.pathname = `/${DB_NAME}`;
const runnerUrl = url.toString();

const journal = JSON.parse(
  readFileSync(
    new URL("../../../migrations/meta/_journal.json", import.meta.url),
    "utf8",
  ),
) as { entries: { tag: string }[] };
const allTags = journal.entries.map((e) => e.tag);

async function admin(sql: string) {
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  try {
    await c.query(sql);
  } finally {
    await c.end();
  }
}

describe("runMigrations", () => {
  beforeAll(async () => {
    await admin(`DROP DATABASE IF EXISTS ${DB_NAME}`);
    await admin(`CREATE DATABASE ${DB_NAME}`);
  });
  afterAll(() => admin(`DROP DATABASE IF EXISTS ${DB_NAME}`));

  it("applies every migration on a fresh database and reports their tags", async () => {
    const result = await runMigrations(runnerUrl);
    expect(result.applied).toEqual(allTags);
  });

  it("reports nothing to apply on a second run", async () => {
    const result = await runMigrations(runnerUrl);
    expect(result.applied).toEqual([]);
    expect(result.alreadyApplied).toBe(allTags.length);
  });

  it("gives up on a migration that waits for a lock instead of blocking the app", async () => {
    const folder = mkdtempSync(join(tmpdir(), "migrate-lock-"));
    mkdirSync(join(folder, "meta"));
    const tag = "9999_lock_probe";
    // Newer than every real migration, or drizzle would skip it.
    const when = Date.now();
    writeFileSync(
      join(folder, `${tag}.sql`),
      "ALTER TABLE lock_probe ADD COLUMN x int;",
    );
    writeFileSync(
      join(folder, "meta", "_journal.json"),
      JSON.stringify({
        version: "7",
        dialect: "postgresql",
        entries: [{ idx: 0, version: "7", when, tag, breakpoints: true }],
      }),
    );
    // Another session holds the table, as a long app query would.
    const holder = new Client({ connectionString: runnerUrl });
    await holder.connect();
    await holder.query("CREATE TABLE IF NOT EXISTS lock_probe (id int)");
    await holder.query("BEGIN; LOCK TABLE lock_probe IN ACCESS SHARE MODE");
    try {
      const error = await runMigrations(runnerUrl, folder).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(describeError(error)).toMatch(/lock timeout|55P03/);
    } finally {
      await holder.query("ROLLBACK");
      await holder.query("DROP TABLE IF EXISTS lock_probe");
      // Should the guard ever fail, the probe must not stay recorded: a future
      // timestamp in the history would hide the next real migrations.
      await holder.query(
        "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = $1",
        [when],
      );
      await holder.end();
      rmSync(folder, { recursive: true, force: true });
    }
  }, 30_000);

  it("rejects an unreachable database with a readable error", async () => {
    const error = await runMigrations("postgres://postgres@localhost:1/x").then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeDefined();
    expect(describeError(error)).toMatch(/ECONNREFUSED|connect/i);
  });
});
