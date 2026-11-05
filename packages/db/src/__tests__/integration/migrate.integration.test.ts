import { readFileSync } from "node:fs";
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

  it("rejects an unreachable database with a readable error", async () => {
    const error = await runMigrations("postgres://postgres@localhost:1/x").then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeDefined();
    expect(describeError(error)).toMatch(/ECONNREFUSED|connect/i);
  });
});
