interface PgErrorLike {
  code?: unknown;
  constraint?: unknown;
  cause?: PgErrorLike;
}

// Drivers (and the Drizzle wrapper) may nest the Postgres error under `cause`.
const pgError = (error: unknown): PgErrorLike | undefined => {
  const e = error as PgErrorLike | null;
  return e?.code ? e : e?.cause;
};

/** Postgres `unique_violation` (23505) and the violated constraint or index name. */
export const uniqueViolation = (
  error: unknown,
): { constraint: string | undefined } | null => {
  const e = pgError(error);
  if (e?.code !== "23505") return null;
  return {
    constraint: typeof e.constraint === "string" ? e.constraint : undefined,
  };
};

/** Postgres `exclusion_violation` (23P01): an EXCLUDE constraint such as `booking_no_overlap`. */
export const exclusionViolation = (
  error: unknown,
): { constraint: string | undefined } | null => {
  const e = pgError(error);
  if (e?.code !== "23P01") return null;
  return {
    constraint: typeof e.constraint === "string" ? e.constraint : undefined,
  };
};
