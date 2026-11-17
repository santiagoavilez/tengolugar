import type { db as DbClient } from "@acme/db";
import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  SignupPhoneCode,
  SignupPhoneProof,
  sql,
} from "@acme/db";

import type {
  PhoneVerificationRepository,
  PhoneVerificationStore,
} from "../phone-verification/phone-verification.service";

type DbType = typeof DbClient;

export const createSignupPhoneRepository = (
  db: DbType,
): PhoneVerificationRepository => ({
  withPhoneLock: (clerkUserId, phone, work) =>
    db.transaction(async (tx) => {
      // The paid-message budget is global per phone; row access remains Clerk-user-scoped.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`signup-phone-verification:${phone}`}))`,
      );
      const owned = and(
        eq(SignupPhoneCode.clerkUserId, clerkUserId),
        eq(SignupPhoneCode.phone, phone),
      );
      const store: PhoneVerificationStore = {
        countRequests: async (since) => {
          const [row] = await tx
            .select({ total: count() })
            .from(SignupPhoneCode)
            .where(
              and(
                eq(SignupPhoneCode.phone, phone),
                gt(SignupPhoneCode.createdAt, since),
              ),
            );
          return row?.total ?? 0;
        },
        reserveCode: async (data) => {
          const previous = await tx
            .select({ id: SignupPhoneCode.id })
            .from(SignupPhoneCode)
            .where(and(owned, isNull(SignupPhoneCode.usedAt)));
          const [inserted] = await tx
            .insert(SignupPhoneCode)
            .values({ ...data, clerkUserId, phone })
            .returning({ id: SignupPhoneCode.id });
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
            .update(SignupPhoneCode)
            .set({ usedAt: at })
            .where(
              and(
                owned,
                inArray(SignupPhoneCode.id, ids),
                isNull(SignupPhoneCode.usedAt),
              ),
            );
        },
        deleteCode: async (id) => {
          await tx
            .delete(SignupPhoneCode)
            .where(and(owned, eq(SignupPhoneCode.id, id)));
        },
        latestCode: async () => {
          const [row] = await tx
            .select()
            .from(SignupPhoneCode)
            .where(and(owned, isNull(SignupPhoneCode.usedAt)))
            .orderBy(desc(SignupPhoneCode.createdAt), desc(SignupPhoneCode.id))
            .limit(1);
          return row ?? null;
        },
        incrementAttempts: async (id) => {
          await tx
            .update(SignupPhoneCode)
            .set({ attempts: sql`${SignupPhoneCode.attempts} + 1` })
            .where(and(owned, eq(SignupPhoneCode.id, id)));
        },
        consumeCode: async (id, at) => {
          await tx
            .update(SignupPhoneCode)
            .set({ usedAt: at })
            .where(and(owned, eq(SignupPhoneCode.id, id)));
        },
        insertProof: async (data) => {
          await tx
            .insert(SignupPhoneProof)
            .values({ ...data, clerkUserId, phone });
        },
      };
      return work(store);
    }),
  findProof: async (clerkUserId, phone, tokenHash, at) => {
    const [row] = await db
      .select({ id: SignupPhoneProof.id })
      .from(SignupPhoneProof)
      .where(
        and(
          eq(SignupPhoneProof.clerkUserId, clerkUserId),
          eq(SignupPhoneProof.phone, phone),
          eq(SignupPhoneProof.tokenHash, tokenHash),
          gt(SignupPhoneProof.expiresAt, at),
        ),
      )
      .limit(1);
    return !!row;
  },
});
