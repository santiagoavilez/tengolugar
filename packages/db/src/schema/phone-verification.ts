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
import { accountIdColumn } from "./catalog";

export const PhoneVerificationCode = pgTable(
  "phone_verification_code",
  {
    id: id(),
    accountId: accountIdColumn(),
    phone: text().notNull(),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: timestamptz().notNull(),
    usedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    index("phone_verification_code_account_phone_created_idx").on(
      t.accountId,
      t.phone,
      t.createdAt,
    ),
    check(
      "phone_verification_code_attempts",
      sql`${t.attempts} between 0 and 5`,
    ),
    check("phone_verification_code_phone", sql`${t.phone} ~ '^549[0-9]{10}$'`),
  ],
).enableRLS();

export const PhoneVerificationProof = pgTable(
  "phone_verification_proof",
  {
    id: id(),
    accountId: accountIdColumn(),
    phone: text().notNull(),
    tokenHash: text().notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("phone_verification_proof_account_phone_token_key").on(
      t.accountId,
      t.phone,
      t.tokenHash,
    ),
    check("phone_verification_proof_phone", sql`${t.phone} ~ '^549[0-9]{10}$'`),
  ],
).enableRLS();
