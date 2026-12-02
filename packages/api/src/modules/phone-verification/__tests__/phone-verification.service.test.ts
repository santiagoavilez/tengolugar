import { expect, it, vi } from "vitest";

import { createWhatsAppCodeSender } from "../../../lib/whatsapp-code-sender";
import { createPhoneVerificationFake } from "../../../testing/phone-verification-fake";
import { createPhoneVerificationService } from "../phone-verification.service";

const PHONE = "5492984123456";
const ACCOUNT = "account-a";
const START = new Date("2026-11-15T12:00:00Z");

const setup = () => {
  let time = START.getTime();
  const repository = createPhoneVerificationFake();
  const sender = { sendCode: vi.fn().mockResolvedValue(undefined) };
  const generateCode = vi.fn().mockReturnValue("123456");
  const service = createPhoneVerificationService({
    repository,
    sender,
    generateCode,
    now: () => new Date(time),
  });
  return {
    service,
    repository,
    sender,
    generateCode,
    advance: (ms: number) => {
      time += ms;
    },
  };
};

it("sends six digits and stores only a salted hash with ten-minute expiry", async () => {
  const { service, sender, repository } = setup();
  await service.requestCode(ACCOUNT, PHONE);
  expect(sender.sendCode).toHaveBeenCalledWith(PHONE, "123456", ACCOUNT);
  expect(repository.codes).toHaveLength(1);
  expect(repository.codes[0]?.codeHash).toMatch(/^[a-f0-9]{32}:[a-f0-9]{64}$/);
  expect(repository.codes[0]?.codeHash).not.toBe("123456");
  expect(repository.codes[0]?.expiresAt).toEqual(
    new Date(START.getTime() + 600_000),
  );
});

it("generates exactly six random decimal digits by default", async () => {
  const sender = { sendCode: vi.fn().mockResolvedValue(undefined) };
  const service = createPhoneVerificationService({
    repository: createPhoneVerificationFake(),
    sender,
    now: () => START,
  });
  await service.requestCode(ACCOUNT, PHONE);
  expect(sender.sendCode).toHaveBeenCalledWith(
    PHONE,
    expect.stringMatching(/^\d{6}$/),
    ACCOUNT,
  );
});

it.each([ACCOUNT, null])(
  "logs the account resolved for the Clerk caller (%s) without changing code scope",
  async (accountId) => {
    const repository = createPhoneVerificationFake();
    const record = vi.fn().mockResolvedValue(undefined);
    const sender = createWhatsAppCodeSender({
      production: true,
      phoneNumberId: "123",
      accessToken: "secret",
      fetch: vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response()),
      record,
    });
    const findAccountId = vi.fn().mockResolvedValue(accountId);
    const deps = {
      repository,
      sender,
      scope: "signup" as const,
      findAccountId,
      generateCode: () => "123456",
      now: () => START,
    };
    const service = createPhoneVerificationService(deps);

    await service.requestCode("user_signup", PHONE);

    expect(record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ accountId, outcome: "sent" }),
    );
    expect(findAccountId).toHaveBeenCalledExactlyOnceWith("user_signup");
    await expect(
      service.verifyCode("user_signup", PHONE, "123456"),
    ).resolves.toHaveProperty("proofToken");
  },
);

it("sends a signup code without account attribution when the lookup fails", async () => {
  const sender = { sendCode: vi.fn().mockResolvedValue(undefined) };
  const service = createPhoneVerificationService({
    repository: createPhoneVerificationFake(),
    sender,
    scope: "signup",
    findAccountId: vi.fn().mockRejectedValue(new Error("storage down")),
    now: () => START,
    generateCode: () => "123456",
  });

  await service.requestCode("user_signup", PHONE);

  expect(sender.sendCode).toHaveBeenCalledExactlyOnceWith(
    PHONE,
    "123456",
    null,
  );
});

it("skips account attribution for a signup request over the phone budget", async () => {
  const findAccountId = vi.fn().mockResolvedValue(ACCOUNT);
  const service = createPhoneVerificationService({
    repository: createPhoneVerificationFake(),
    sender: { sendCode: vi.fn().mockResolvedValue(undefined) },
    scope: "signup",
    findAccountId,
    now: () => START,
  });
  for (let i = 0; i < 3; i++) await service.requestCode("user_signup", PHONE);
  findAccountId.mockClear();

  await expect(service.requestCode("user_signup", PHONE)).rejects.toMatchObject(
    {
      code: "TOO_MANY_REQUESTS",
    },
  );
  expect(findAccountId).not.toHaveBeenCalled();
});

it("allows only three sent codes per phone across accounts in a rolling hour", async () => {
  const { service, sender, advance } = setup();
  for (let i = 0; i < 3; i++) await service.requestCode(ACCOUNT, PHONE);
  await expect(service.requestCode(ACCOUNT, PHONE)).rejects.toMatchObject({
    code: "TOO_MANY_REQUESTS",
  });
  expect(sender.sendCode).toHaveBeenCalledTimes(3);
  await expect(service.requestCode("account-b", PHONE)).rejects.toMatchObject({
    code: "TOO_MANY_REQUESTS",
  });
  await service.requestCode("account-b", "5492984000000");
  advance(3_600_000);
  await service.requestCode(ACCOUNT, PHONE);
  expect(sender.sendCode).toHaveBeenCalledTimes(5);
});

it("commits the reservation before sending and releases the phone lock during delivery", async () => {
  const repository = createPhoneVerificationFake();
  let inTransaction = false;
  const withPhoneLock = repository.withPhoneLock.bind(repository);
  repository.withPhoneLock = async (account, phone, work) => {
    inTransaction = true;
    try {
      return await withPhoneLock(account, phone, work);
    } finally {
      inTransaction = false;
    }
  };
  const service = createPhoneVerificationService({
    repository,
    now: () => START,
    sender: {
      sendCode: () => {
        expect(inTransaction).toBe(false);
        expect(repository.codes).toHaveLength(1);
        return Promise.resolve();
      },
    },
  });
  await service.requestCode(ACCOUNT, PHONE);
});

it("keeps a delivered reservation counted when finalization storage fails", async () => {
  const repository = createPhoneVerificationFake();
  const withPhoneLock = repository.withPhoneLock.bind(repository);
  let transactions = 0;
  repository.withPhoneLock = (account, phone, work) => {
    if (++transactions === 2) return Promise.reject(new Error("storage down"));
    return withPhoneLock(account, phone, work);
  };
  const sender = { sendCode: vi.fn().mockResolvedValue(undefined) };
  const service = createPhoneVerificationService({
    repository,
    sender,
    now: () => START,
    generateCode: () => "123456",
  });
  await expect(service.requestCode(ACCOUNT, PHONE)).rejects.toThrow(
    "storage down",
  );
  expect(sender.sendCode).toHaveBeenCalledTimes(1);
  expect(repository.codes).toHaveLength(1);
  await expect(
    service.verifyCode(ACCOUNT, PHONE, "123456"),
  ).resolves.toMatchObject({
    proofToken: expect.any(String),
  });
});

it("does not invalidate a newer delivery when an older send finishes last", async () => {
  const { service, sender, generateCode } = setup();
  let finishFirst: () => void = () => {
    throw new Error("send not started");
  };
  let started: () => void = () => {
    throw new Error("start not awaited");
  };
  const sending = new Promise<void>((resolve) => {
    started = resolve;
  });
  sender.sendCode.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finishFirst = resolve;
        started();
      }),
  );
  const first = service.requestCode(ACCOUNT, PHONE);
  await sending;
  generateCode.mockReturnValue("654321");
  await service.requestCode(ACCOUNT, PHONE);
  finishFirst();
  await first;
  await expect(
    service.verifyCode(ACCOUNT, PHONE, "654321"),
  ).resolves.toMatchObject({
    proofToken: expect.any(String),
  });
});

it("does not persist a sent code when the sender fails", async () => {
  const { service, sender, repository } = setup();
  sender.sendCode.mockRejectedValueOnce(new Error("provider unavailable"));
  await expect(service.requestCode(ACCOUNT, PHONE)).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
  expect(repository.codes).toHaveLength(0);
});

it("fails closed in production without WhatsApp credentials and stores no code", async () => {
  const repository = createPhoneVerificationFake();
  const service = createPhoneVerificationService({
    repository,
    sender: createWhatsAppCodeSender({ production: true }),
    now: () => START,
  });
  await expect(service.requestCode(ACCOUNT, PHONE)).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
  expect(repository.codes).toHaveLength(0);
});

it("rejects a wrong or expired code and locks after five wrong attempts", async () => {
  const { service, advance, repository } = setup();
  await service.requestCode(ACCOUNT, PHONE);
  for (let i = 0; i < 5; i++)
    await expect(
      service.verifyCode(ACCOUNT, PHONE, "999999"),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(repository.codes[0]?.attempts).toBe(5);
  await expect(
    service.verifyCode(ACCOUNT, PHONE, "123456"),
  ).rejects.toMatchObject({ message: expect.stringContaining("intentos") });
  await service.requestCode(ACCOUNT, PHONE);
  advance(600_000);
  await expect(
    service.verifyCode(ACCOUNT, PHONE, "123456"),
  ).rejects.toMatchObject({ message: expect.stringContaining("venció") });
  expect(repository.proofs).toHaveLength(0);
});

it("replaces the previous code and consumes the successful code exactly once", async () => {
  const { service, generateCode } = setup();
  await service.requestCode(ACCOUNT, PHONE);
  generateCode.mockReturnValue("654321");
  await service.requestCode(ACCOUNT, PHONE);
  await expect(
    service.verifyCode(ACCOUNT, PHONE, "123456"),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(
    service.verifyCode(ACCOUNT, PHONE, "654321"),
  ).resolves.toMatchObject({ proofToken: expect.any(String) });
  await expect(
    service.verifyCode(ACCOUNT, PHONE, "654321"),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
});

it("returns a random reusable proof stored hashed for ninety days and scoped to account and phone", async () => {
  const { service, repository, advance } = setup();
  await service.requestCode(ACCOUNT, PHONE);
  const proof = await service.verifyCode(ACCOUNT, PHONE, "123456");
  expect(proof.proofToken).toHaveLength(43);
  expect(repository.proofs[0]?.tokenHash).not.toEqual(proof.proofToken);
  expect(proof.expiresAt).toEqual(new Date(START.getTime() + 90 * 86_400_000));
  await expect(
    service.isVerified(ACCOUNT, PHONE, proof.proofToken),
  ).resolves.toBe(true);
  await expect(
    service.isVerified(ACCOUNT, PHONE, proof.proofToken),
  ).resolves.toBe(true);
  await expect(
    service.isVerified("account-b", PHONE, proof.proofToken),
  ).resolves.toBe(false);
  await expect(
    service.isVerified(ACCOUNT, "5492984000000", proof.proofToken),
  ).resolves.toBe(false);
  await expect(service.isVerified(ACCOUNT, PHONE, undefined)).resolves.toBe(
    false,
  );
  advance(90 * 86_400_000);
  await expect(
    service.isVerified(ACCOUNT, PHONE, proof.proofToken),
  ).resolves.toBe(false);
});
