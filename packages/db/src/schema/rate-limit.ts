import { integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import { timestamptz } from "./_common";

/**
 * Abuse counters of the public endpoints: one row per key (`<rule>:<ip>`) and
 * fixed window. The ONLY table besides `Account` without `accountId`: a
 * visitor is counted before any barber is resolved, and the row holds no
 * tenant data. Never add a column that does. Purged daily by the cron.
 */
export const RateLimit = pgTable(
  "rate_limit",
  {
    key: text().notNull(),
    windowStart: timestamptz().notNull(),
    count: integer().notNull().default(1),
  },
  (t) => [
    primaryKey({ name: "rate_limit_pk", columns: [t.key, t.windowStart] }),
  ],
).enableRLS();
