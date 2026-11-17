import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../migrations", import.meta.url),
);

/**
 * A migration waiting for a lock queues every app query on that table behind
 * it, so it gives up instead (deploy fails, retry later). Session-level SET:
 * the migrations URL is the session pooler and the pool has one connection.
 */
const LOCK_TIMEOUT = "5s";

interface JournalEntry {
  tag: string;
  when: number;
}

export interface MigrationResult {
  /** Tags applied by this run, in journal order. */
  applied: string[];
  /** Migrations that were already applied before this run. */
  alreadyApplied: number;
}

/** Tags of the journal entries recorded in drizzle's history table (matched by `created_at` = `when`). */
async function appliedTags(pool: Pool, journal: JournalEntry[]) {
  const exists = await pool.query(
    "SELECT to_regclass('drizzle.__drizzle_migrations') AS t",
  );
  if (!(exists.rows[0] as { t: string | null }).t) return [];
  const { rows } = await pool.query(
    "SELECT created_at FROM drizzle.__drizzle_migrations",
  );
  const done = new Set(
    rows.map((r: { created_at: string }) => Number(r.created_at)),
  );
  return journal.filter((e) => done.has(e.when)).map((e) => e.tag);
}

/** Applies pending migrations with drizzle's migrator (same history table as drizzle-kit). */
export async function runMigrations(
  connectionString: string,
  migrationsFolder = MIGRATIONS_FOLDER,
): Promise<MigrationResult> {
  const { entries } = JSON.parse(
    readFileSync(`${migrationsFolder}/meta/_journal.json`, "utf8"),
  ) as { entries: JournalEntry[] };
  const pool = new Pool({ connectionString, max: 1 });
  pool.on("connect", (client) => {
    // A failed SET means a broken connection: the next query reports it readably.
    client
      .query(`SET lock_timeout = '${LOCK_TIMEOUT}'`)
      .catch((e: unknown) =>
        console.error("migrate: could not set lock_timeout", describeError(e)),
      );
  });
  try {
    const before = await appliedTags(pool, entries);
    await migrate(drizzle({ client: pool }), { migrationsFolder });
    const after = await appliedTags(pool, entries);
    return {
      applied: after.filter((t) => !before.includes(t)),
      alreadyApplied: before.length,
    };
  } finally {
    await pool.end();
  }
}

/** Message plus pg's `code`/`detail`; unwraps AggregateError (empty message on ECONNREFUSED). */
export function describeError(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const err = e as Error & {
    code?: string;
    detail?: string;
    errors?: unknown[];
  };
  const parts = [err.message || err.name];
  if (err.code) parts.push(`code: ${err.code}`);
  if (err.detail) parts.push(`detail: ${err.detail}`);
  if (err.errors?.length) parts.push(...err.errors.map(describeError));
  if (err.cause) parts.push(`cause: ${describeError(err.cause)}`);
  return parts.join("\n");
}
