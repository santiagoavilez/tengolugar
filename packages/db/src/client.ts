import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { drizzle as drizzleNode } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { Pool } from "pg";
import postgres from "postgres";

import * as schema from "./schema";
import { LOCK_TIMEOUT_MS, STATEMENT_TIMEOUT_MS } from "./timeouts";

// Production runs on Vercel serverless against the Supabase transaction pooler
// (Supavisor, port 6543). `postgres.js` is the Supabase-recommended driver for
// this setup:
//   - prepare: false   → Supavisor transaction mode does not support named
//                        prepared statements; leaving them on causes errors.
//   - max: 3           → each warm function instance holds a single connection,
//                        so concurrent instances don't exhaust the pooler's
//                        client-connection limit (the EMAXCONN error).
//   - idle_timeout: 20 → release idle connections quickly back to the pooler.
//
// For local development we detect a localhost URL and keep `node-postgres`,
// which is the proven path for the local dev workflow.
const connectionString = process.env.POSTGRES_URL ?? "";
const isLocalPostgres = /@(localhost|127\.0\.0\.1|host\.docker\.internal)/.test(
  connectionString,
);

// Both driver branches bound how long a single statement or a blocked lock wait
// may hold a connection, so one runaway query cannot starve a warm instance.
// Generous enough that a legitimate slow query still succeeds.
export const db: PostgresJsDatabase<typeof schema> = isLocalPostgres
  ? (drizzleNode({
      client: new Pool({
        connectionString,
        // `statement_timeout` is a native node-postgres `Pool`/`Client`
        // option (ms); `lock_timeout` has no such native option, so it is
        // passed via the libpq-style `options` startup parameter, exactly
        // like `psql -c "lock_timeout=5000"` would.
        statement_timeout: STATEMENT_TIMEOUT_MS,
        options: `-c lock_timeout=${LOCK_TIMEOUT_MS}`,
      }),
      schema,
      casing: "snake_case",
    }) as unknown as PostgresJsDatabase<typeof schema>)
  : drizzlePostgres({
      client: postgres(connectionString, {
        prepare: false,
        max: 3,
        idle_timeout: 20,
        // `postgres.js` has no top-level statement/lock timeout option;
        // both GUCs are ordinary session parameters, so they are sent as
        // startup-packet connection parameters instead.
        connection: {
          statement_timeout: STATEMENT_TIMEOUT_MS,
          lock_timeout: LOCK_TIMEOUT_MS,
        },
      }),
      schema,
      casing: "snake_case",
    });
