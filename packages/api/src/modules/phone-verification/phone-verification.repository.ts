import type { db as DbClient } from "@acme/db";
import {
  and,
  count,
  desc,
  eq,
  gt,
  isNull,
  PhoneVerificationCode,
  PhoneVerificationProof,
  sql,
} from "@acme/db";

import type {
  PhoneVerificationRepository,
  PhoneVerificationStore,
} from "./phone-verification.service";

type DbType = typeof DbClient;

export const createPhoneVerificationRepository = (
  db: DbType,
): PhoneVerificationRepository => ({
  withPhoneLock: (accountId, phone, work) =>
    db.transaction(async (tx) => {
      // Send budgets, replacement, attempts and code consumption share this lock.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`phone-verification:${accountId}:${phone}`}))`,
      );
      const owned = and(
        eq(PhoneVerificationCode.accountId, accountId),
        eq(PhoneVerificationCode.phone, phone),
      );
      const store: PhoneVerificationStore = {
        countRequests: async (since) => {
          const [row] = await tx
            .select({ total: count() })
            .from(PhoneVerificationCode)
            .where(and(owned, gt(PhoneVerificationCode.createdAt, since)));
          return row?.total ?? 0;
        },
        replaceCode: async (data) => {
          await tx
            .update(PhoneVerificationCode)
            .set({ usedAt: data.createdAt })
            .where(and(owned, isNull(PhoneVerificationCode.usedAt)));
          await tx
            .insert(PhoneVerificationCode)
            .values({ ...data, accountId, phone });
        },
        latestCode: async () => {
          const [row] = await tx
            .select()
            .from(PhoneVerificationCode)
            .where(and(owned, isNull(PhoneVerificationCode.usedAt)))
            .orderBy(
              desc(PhoneVerificationCode.createdAt),
              desc(PhoneVerificationCode.id),
            )
            .limit(1);
          return row ?? null;
        },
        incrementAttempts: async (id) => {
          await tx
            .update(PhoneVerificationCode)
            .set({ attempts: sql`${PhoneVerificationCode.attempts} + 1` })
            .where(and(owned, eq(PhoneVerificationCode.id, id)));
        },
        consumeCode: async (id, at) => {
          await tx
            .update(PhoneVerificationCode)
            .set({ usedAt: at })
            .where(and(owned, eq(PhoneVerificationCode.id, id)));
        },
        insertProof: async (data) => {
          await tx
            .insert(PhoneVerificationProof)
            .values({ ...data, accountId, phone });
        },
      };
      return work(store);
    }),
  findProof: async (accountId, phone, tokenHash, at) => {
    const [row] = await db
      .select({ id: PhoneVerificationProof.id })
      .from(PhoneVerificationProof)
      .where(
        and(
          eq(PhoneVerificationProof.accountId, accountId),
          eq(PhoneVerificationProof.phone, phone),
          eq(PhoneVerificationProof.tokenHash, tokenHash),
          gt(PhoneVerificationProof.expiresAt, at),
        ),
      )
      .limit(1);
    return !!row;
  },
});
