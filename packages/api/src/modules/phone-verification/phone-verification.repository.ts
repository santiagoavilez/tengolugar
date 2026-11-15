import type { db as DbClient } from "@acme/db";
import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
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
      // The paid-message budget is global per phone; row access remains tenant-scoped.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`phone-verification:${phone}`}))`,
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
            .where(
              and(
                eq(PhoneVerificationCode.phone, phone),
                gt(PhoneVerificationCode.createdAt, since),
              ),
            );
          return row?.total ?? 0;
        },
        reserveCode: async (data) => {
          const previous = await tx
            .select({ id: PhoneVerificationCode.id })
            .from(PhoneVerificationCode)
            .where(and(owned, isNull(PhoneVerificationCode.usedAt)));
          const [inserted] = await tx
            .insert(PhoneVerificationCode)
            .values({ ...data, accountId, phone })
            .returning({ id: PhoneVerificationCode.id });
          if (!inserted)
            throw new Error("Verification code reservation failed");
          return {
            id: inserted.id,
            previousIds: previous.map((row) => row.id),
          };
        },
        retireCodes: async (ids, at) => {
          if (ids.length === 0) return;
          await tx
            .update(PhoneVerificationCode)
            .set({ usedAt: at })
            .where(
              and(
                owned,
                inArray(PhoneVerificationCode.id, ids),
                isNull(PhoneVerificationCode.usedAt),
              ),
            );
        },
        deleteCode: async (id) => {
          await tx
            .delete(PhoneVerificationCode)
            .where(and(owned, eq(PhoneVerificationCode.id, id)));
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
