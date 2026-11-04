/**
 * Session-level timeouts applied to EVERY database connection in `client.ts`,
 * on both driver branches.
 *
 * They live in their own side-effect-free module (rather than inside
 * `client.ts`) so that callers who need to REASON about the budgets can import
 * them without importing the client — importing `@acme/db/client` instantiates
 * a real Drizzle client at module load, which is the wrong thing to do from a
 * unit test or from any code that only needs the number.
 *
 * Anything that wraps a DB-backed read in its own wall-clock deadline must
 * stay strictly under `STATEMENT_TIMEOUT_MS`; a budget at or above it can
 * never fire, because Postgres kills the statement first.
 */

/** Bounded to protect the pooler. */
export const STATEMENT_TIMEOUT_MS = 15_000;

/** Bounded well under the statement timeout so a blocked lock fails fast. */
export const LOCK_TIMEOUT_MS = 5_000;
