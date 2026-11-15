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
  const repository: PhoneVerificationRepository = {
    withPhoneLock: async (accountId, phone, work) => {
      const owned = () =>
        codes.filter((c) => c.accountId === accountId && c.phone === phone);
      const store: PhoneVerificationStore = {
        countRequests: (since) =>
          Promise.resolve(owned().filter((c) => c.createdAt > since).length),
        replaceCode: (data) => {
          for (const code of owned())
            code.usedAt ??= data.createdAt;
          codes.push({
            ...data,
            id: String(codes.length),
            accountId,
            phone,
            attempts: 0,
            usedAt: null,
          });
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
