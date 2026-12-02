import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { TRPCError } from "@trpc/server";

/**
 * The provider may have delivered the message (timeout, abort, lost
 * connection): aborting a request does not unsend it.
 */
export class DeliveryUnconfirmedError extends Error {
  override name = "DeliveryUnconfirmedError";
}

export interface WhatsAppCodeSender {
  sendCode(
    phone: string,
    code: string,
    accountId?: string | null,
  ): Promise<void>;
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
  reserveCode(data: {
    codeHash: string;
    expiresAt: Date;
    createdAt: Date;
  }): Promise<{ id: string; previousIds: string[] }>;
  retireCodes(ids: string[], at: Date): Promise<void>;
  deleteCode(id: string): Promise<void>;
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
  scope?: "signup";
  findAccountId?: (clerkUserId: string) => Promise<string | null>;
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

  const requestCode = async (accountId: string, phone: string) => {
    const code = generateCode();
    const reservation = await deps.repository.withPhoneLock(
      accountId,
      phone,
      async (store) => {
        const current = now();
        if (
          (await store.countRequests(new Date(current.getTime() - HOUR))) >= 3
        )
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message:
              "Ya pediste tres códigos. Esperá una hora para pedir otro.",
          });
        const expiresAt = new Date(current.getTime() + 600_000);
        const reserved = await store.reserveCode({
          codeHash: hashCode(code),
          expiresAt,
          createdAt: current,
        });
        return { ...reserved, expiresAt };
      },
    );
    // Signup/profile codes stay scoped to the Clerk user; this is only for the send log.
    let sendAccountId: string | null = accountId;
    if (deps.scope === "signup") {
      try {
        sendAccountId = (await deps.findAccountId?.(accountId)) ?? null;
      } catch {
        console.error(
          "phone verification: could not read WhatsApp log account",
        );
        sendAccountId = null;
      }
    }
    try {
      await deps.sender.sendCode(phone, code, sendAccountId);
    } catch (error) {
      // Keep the code and its budget slot; older codes stay valid too, since
      // either message may be the one that arrived.
      if (error instanceof DeliveryUnconfirmedError)
        return { expiresAt: reservation.expiresAt };
      await deps.repository.withPhoneLock(accountId, phone, (store) =>
        store.deleteCode(reservation.id),
      );
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message:
          "No pudimos enviar el código por WhatsApp. Probá de nuevo en un momento.",
      });
    }
    // Retire only rows seen before this reservation, never a concurrent newer send.
    await deps.repository.withPhoneLock(accountId, phone, (store) =>
      store.retireCodes(reservation.previousIds, now()),
    );
    return { expiresAt: reservation.expiresAt };
  };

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
