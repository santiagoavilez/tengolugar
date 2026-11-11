import type { db as DbClient } from "@acme/db";
import { lt, RateLimit, sql } from "@acme/db";

type DbType = typeof DbClient;

// Not scoped by accountId on purpose: the counters are per visitor IP and hold
// no tenant data (see the `rate_limit` schema).
export const createRateLimitRepository = (db: DbType) => ({
  /** Adds one hit to the key's window and returns the new count, atomically. */
  hit: async (key: string, windowStart: Date): Promise<number> => {
    const [row] = await db
      .insert(RateLimit)
      .values({ key, windowStart })
      .onConflictDoUpdate({
        target: [RateLimit.key, RateLimit.windowStart],
        set: { count: sql`${RateLimit.count} + 1` },
      })
      .returning({ count: RateLimit.count });
    if (!row) throw new Error("rate limit upsert returned no row");
    return row.count;
  },

  /** Deletes the windows that started before `moment`; returns how many. */
  deleteBefore: async (moment: Date): Promise<number> => {
    const deleted = await db
      .delete(RateLimit)
      .where(lt(RateLimit.windowStart, moment))
      .returning({ key: RateLimit.key });
    return deleted.length;
  },
});
