import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { TRPCError } from "@trpc/server";

export interface WhatsAppCodeSender {
  sendCode(phone: string, code: string): Promise<void>;
}

export interface VerificationCode {
  id: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  usedAt: Date | null;
}

export interface PhoneVerificationStore {
  countRequests(since: Date): Promise<number>;
  replaceCode(data: {
    codeHash: string;
    expiresAt: Date;
    createdAt: Date;
  }): Promise<void>;
  latestCode(): Promise<VerificationCode | null>;
  incrementAttempts(id: string): Promise<void>;
  consumeCode(id: string, at: Date): Promise<void>;
  insertProof(data: {
    tokenHash: string;
    expiresAt: Date;
    createdAt: Date;
  }): Promise<void>;
}

export interface PhoneVerificationRepository {
  withPhoneLock<T>(
    accountId: string,
    phone: string,
    work: (store: PhoneVerificationStore) => Promise<T>,
  ): Promise<T>;
  findProof(
    accountId: string,
    phone: string,
    tokenHash: string,
    at: Date,
  ): Promise<boolean>;
}

const HOUR = 3_600_000;
type VerificationResult =
  { error: string } | { proofToken: string; expiresAt: Date };
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const hashCode = (code: string) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(code, salt, 32).toString("hex")}`;
};

export const createPhoneVerificationService = (deps: {
  repository: PhoneVerificationRepository;
  sender: WhatsAppCodeSender;
  now?: () => Date;
  generateCode?: () => string;
  generateToken?: () => string;
}) => {
  const now = deps.now ?? (() => new Date());
  const generateCode =
    deps.generateCode ??
    (() => String(randomInt(0, 1_000_000)).padStart(6, "0"));
  const generateToken =
    deps.generateToken ?? (() => randomBytes(32).toString("base64url"));

  const requestCode = (accountId: string, phone: string) =>
    deps.repository.withPhoneLock(accountId, phone, async (store) => {
      const current = now();
      if ((await store.countRequests(new Date(current.getTime() - HOUR))) >= 3)
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Ya pediste tres códigos. Esperá una hora para pedir otro.",
        });
      const code = generateCode();
      try {
        await deps.sender.sendCode(phone, code);
      } catch {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message:
            "No pudimos enviar el código por WhatsApp. Probá de nuevo en un momento.",
        });
      }
      const sentAt = now();
      await store.replaceCode({
        codeHash: hashCode(code),
        expiresAt: new Date(sentAt.getTime() + 600_000),
        createdAt: sentAt,
      });
      return { expiresAt: new Date(sentAt.getTime() + 600_000) };
    });

  const verifyCode = async (accountId: string, phone: string, code: string) => {
    // Return refusals before throwing: an incorrect attempt must COMMIT, not roll back.
    const result = await deps.repository.withPhoneLock(
      accountId,
      phone,
      async (store): Promise<VerificationResult> => {
        const current = now();
        const found = await store.latestCode();
        if (!found || found.usedAt)
          return { error: "Pedí un nuevo código para verificar tu WhatsApp." };
        if (found.attempts >= 5)
          return {
            error: "Llegaste al máximo de intentos. Pedí un nuevo código.",
          };
        if (found.expiresAt <= current)
          return { error: "El código venció. Pedí uno nuevo." };
        const [salt, digest] = found.codeHash.split(":");
        if (
          !salt ||
          !digest ||
          !/^[a-f0-9]{64}$/.test(digest) ||
          !timingSafeEqual(
            scryptSync(code, salt, 32),
            Buffer.from(digest, "hex"),
          )
        ) {
          const exhausted = found.attempts + 1 >= 5;
          await store.incrementAttempts(found.id);
          return {
            error: exhausted
              ? "Llegaste al máximo de intentos. Pedí un nuevo código."
              : "El código es incorrecto. Revisalo e intentá de nuevo.",
          };
        }
        const proofToken = generateToken();
        const expiresAt = new Date(current.getTime() + 90 * 24 * HOUR);
        await store.consumeCode(found.id, current);
        await store.insertProof({
          tokenHash: hashToken(proofToken),
          expiresAt,
          createdAt: current,
        });
        return { proofToken, expiresAt };
      },
    );
    if ("error" in result)
      throw new TRPCError({ code: "BAD_REQUEST", message: result.error });
    return result;
  };

  const isVerified = (accountId: string, phone: string, proofToken?: string) =>
    proofToken
      ? deps.repository.findProof(
          accountId,
          phone,
          hashToken(proofToken),
          now(),
        )
      : Promise.resolve(false);

  return { requestCode, verifyCode, isVerified };
};
