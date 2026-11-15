import type {
  PhoneVerificationRepository,
  PhoneVerificationStore,
  VerificationCode,
} from "../modules/phone-verification/phone-verification.service";

type Code = VerificationCode & {
  accountId: string;
  phone: string;
  createdAt: Date;
};
interface Proof {
  accountId: string;
  phone: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

export const createPhoneVerificationFake = () => {
  const codes: Code[] = [];
  const proofs: Proof[] = [];
  let nextId = 0;
  const repository: PhoneVerificationRepository = {
    withPhoneLock: async (accountId, phone, work) => {
      const owned = () =>
        codes.filter((c) => c.accountId === accountId && c.phone === phone);
      const store: PhoneVerificationStore = {
        countRequests: (since) =>
          Promise.resolve(
            codes.filter((c) => c.phone === phone && c.createdAt > since)
              .length,
          ),
        reserveCode: (data) => {
          const previousIds = owned()
            .filter((c) => c.usedAt === null)
            .map((c) => c.id);
          const id = String(nextId++);
          codes.push({
            ...data,
            id,
            accountId,
            phone,
            attempts: 0,
            usedAt: null,
          });
          return Promise.resolve({ id, previousIds });
        },
        retireCodes: (ids, at) => {
          for (const code of owned())
            if (ids.includes(code.id)) code.usedAt ??= at;
          return Promise.resolve();
        },
        deleteCode: (id) => {
          const index = codes.findIndex(
            (c) =>
              c.accountId === accountId && c.phone === phone && c.id === id,
          );
          if (index !== -1) codes.splice(index, 1);
          return Promise.resolve();
        },
        latestCode: () =>
          Promise.resolve(
            owned()
              .filter((c) => c.usedAt === null)
              .at(-1) ?? null,
          ),
        incrementAttempts: (id) => {
          const code = owned().find((c) => c.id === id);
          if (code) code.attempts++;
          return Promise.resolve();
        },
        consumeCode: (id, at) => {
          const code = owned().find((c) => c.id === id);
          if (code) code.usedAt = at;
          return Promise.resolve();
        },
        insertProof: (data) => {
          proofs.push({ ...data, accountId, phone });
          return Promise.resolve();
        },
      };
      return work(store);
    },
    findProof: (accountId, phone, tokenHash, at) =>
      Promise.resolve(
        proofs.some(
          (p) =>
            p.accountId === accountId &&
            p.phone === phone &&
            p.tokenHash === tokenHash &&
            p.expiresAt > at,
        ),
      ),
  };
  return { ...repository, codes, proofs };
};
