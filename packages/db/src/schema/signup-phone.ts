import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  unique,
} from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz } from "./_common";

export const SignupPhoneCode = pgTable(
  "signup_phone_code",
  {
    id: id(),
    clerkUserId: text().notNull(),
    phone: text().notNull(),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: timestamptz().notNull(),
    usedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    index("signup_phone_code_user_phone_created_idx").on(
      t.clerkUserId,
      t.phone,
      t.createdAt,
    ),
    check("signup_phone_code_attempts", sql`${t.attempts} between 0 and 5`),
    check("signup_phone_code_phone", sql`${t.phone} ~ '^549[0-9]{10}$'`),
  ],
).enableRLS();

export const SignupPhoneProof = pgTable(
  "signup_phone_proof",
  {
    id: id(),
    clerkUserId: text().notNull(),
    phone: text().notNull(),
    tokenHash: text().notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("signup_phone_proof_user_phone_token_key").on(
      t.clerkUserId,
      t.phone,
      t.tokenHash,
    ),
    check("signup_phone_proof_phone", sql`${t.phone} ~ '^549[0-9]{10}$'`),
  ],
).enableRLS();

export const TrialPhone = pgTable(
  "trial_phone",
  {
    phone: text().primaryKey(),
    createdAt: createdAt(),
  },
  (t) => [check("trial_phone_phone", sql`${t.phone} ~ '^549[0-9]{10}$'`)],
).enableRLS();
