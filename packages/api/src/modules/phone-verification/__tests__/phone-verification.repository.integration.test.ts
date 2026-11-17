import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import {
  Account,
  Booking,
  eq,
  PhoneVerificationCode,
  PhoneVerificationProof,
  Service,
  sql,
  WeeklySchedule,
} from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createPublicBookingRepository } from "../../public-booking/public-booking.repository";
import { createPublicBookingService } from "../../public-booking/public-booking.service";
import { createPhoneVerificationRepository } from "../phone-verification.repository";
import { createPhoneVerificationService } from "../phone-verification.service";

beforeAll(setupTestDb);
afterAll(closeTestDb);
beforeEach(truncateAll);

it("serializes paid requests and wrong attempts while isolating verification rows by account", async () => {
  const a = await seedAccount("phone-a");
  const b = await seedAccount("phone-b");
  let now = new Date("2026-11-15T12:00:00Z");
  const phone = "5492984123456";
  const repository = createPhoneVerificationRepository(
    testDb() as unknown as Parameters<
      typeof createPhoneVerificationRepository
    >[0],
  );
  let sent = 0;
  const service = createPhoneVerificationService({
    repository,
    now: () => now,
    generateCode: () => "123456",
    sender: {
      sendCode: () => {
        sent++;
        return Promise.resolve();
      },
    },
  });
  const requests = await Promise.allSettled(
    Array.from({ length: 6 }, () => service.requestCode(a.id, phone)),
  );
  expect(requests.filter((r) => r.status === "fulfilled")).toHaveLength(3);
  expect(sent).toBe(3);
  await Promise.allSettled(
    Array.from({ length: 8 }, () => service.verifyCode(a.id, phone, "000000")),
  );
  const codes = await testDb()
    .select()
    .from(PhoneVerificationCode)
    .where(eq(PhoneVerificationCode.accountId, a.id));
  expect(codes.find((c) => c.usedAt === null)?.attempts).toBe(5);
  await expect(service.verifyCode(a.id, phone, "123456")).rejects.toMatchObject(
    { code: "BAD_REQUEST" },
  );
  now = new Date(now.getTime() + 3_600_000);
  await service.requestCode(b.id, phone);
  const verified = await Promise.allSettled(
    Array.from({ length: 2 }, () => service.verifyCode(b.id, phone, "123456")),
  );
  expect(verified.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const success = verified.find((r) => r.status === "fulfilled");
  if (success?.status !== "fulfilled")
    throw new Error("verification did not succeed");
  const proof = success.value;
  await expect(service.isVerified(a.id, phone, proof.proofToken)).resolves.toBe(
    false,
  );
  await expect(service.isVerified(b.id, phone, proof.proofToken)).resolves.toBe(
    true,
  );
  const proofs = await testDb()
    .select()
    .from(PhoneVerificationProof)
    .where(eq(PhoneVerificationProof.accountId, b.id));
  expect(proofs).toHaveLength(1);
  expect(proofs[0]?.tokenHash).not.toEqual(proof.proofToken);
});

it("serializes the global phone budget across concurrent barber accounts", async () => {
  const a = await seedAccount("global-phone-a");
  const b = await seedAccount("global-phone-b");
  let sent = 0;
  const service = createPhoneVerificationService({
    repository: createPhoneVerificationRepository(
      testDb() as unknown as Parameters<
        typeof createPhoneVerificationRepository
      >[0],
    ),
    now: () => new Date("2026-11-15T12:00:00Z"),
    sender: {
      sendCode: () => {
        sent++;
        return Promise.resolve();
      },
    },
  });
  const results = await Promise.allSettled(
    Array.from({ length: 8 }, (_, i) =>
      service.requestCode(i % 2 === 0 ? a.id : b.id, "5492984123456"),
    ),
  );
  expect(
    results.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(3);
  expect(sent).toBe(3);
  expect(results.filter((result) => result.status === "rejected")).toEqual(
    Array.from({ length: 5 }, () =>
      expect.objectContaining({
        reason: expect.objectContaining({ code: "TOO_MANY_REQUESTS" }),
      }),
    ),
  );
});

it("rolls back failed sends without invalidating the last delivered code", async () => {
  const account = await seedAccount("phone-send-failure");
  const repository = createPhoneVerificationRepository(
    testDb() as unknown as Parameters<
      typeof createPhoneVerificationRepository
    >[0],
  );
  let fail = false;
  const service = createPhoneVerificationService({
    repository,
    now: () => new Date("2026-11-15T12:00:00Z"),
    generateCode: () => (fail ? "654321" : "123456"),
    sender: {
      sendCode: () =>
        fail ? Promise.reject(new Error("down")) : Promise.resolve(),
    },
  });
  await service.requestCode(account.id, "5492984123456");
  fail = true;
  await expect(
    service.requestCode(account.id, "5492984123456"),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  const rows = await testDb()
    .select()
    .from(PhoneVerificationCode)
    .where(eq(PhoneVerificationCode.accountId, account.id));
  expect(rows).toHaveLength(1);
  expect(rows[0]?.usedAt).toBeNull();
  await expect(
    service.verifyCode(account.id, "5492984123456", "123456"),
  ).resolves.toMatchObject({ proofToken: expect.any(String) });
});

it("commits a reservation and releases the database phone lock before sending", async () => {
  const account = await seedAccount("phone-outside-transaction");
  const repository = createPhoneVerificationRepository(
    testDb() as unknown as Parameters<
      typeof createPhoneVerificationRepository
    >[0],
  );
  const at = new Date("2026-11-15T12:00:00Z");
  const phone = "5492984123456";
  const service = createPhoneVerificationService({
    repository,
    now: () => at,
    sender: {
      sendCode: async () => {
        const reserved = await testDb()
          .select()
          .from(PhoneVerificationCode)
          .where(eq(PhoneVerificationCode.accountId, account.id));
        expect(reserved).toHaveLength(1);
        const lock = await testDb().execute(
          sql`select pg_try_advisory_xact_lock(hashtext(${`phone-verification:${phone}`})) as acquired`,
        );
        expect(lock.rows[0]).toMatchObject({ acquired: true });
      },
    },
  });
  await service.requestCode(account.id, phone);
});

it("requires a live tenant proof before booking and retains phone caps and slot conflicts", async () => {
  const account = await seedAccount("proof-booking");
  // The clock jumps 90 days below to expire the proof; the account must not
  // expire with it (its trial default is 30 days from the real clock).
  await testDb()
    .update(Account)
    .set({ accessUntil: new Date("2999-01-01T00:00:00Z") })
    .where(eq(Account.id, account.id));
  const professional = await seedProfessional(account.id, "proof-booking");
  const [catalog] = await testDb()
    .insert(Service)
    .values({
      accountId: account.id,
      professionalId: professional.id,
      name: "Corte",
      durationMin: 30,
      price: 8000,
    })
    .returning();
  if (!catalog) throw new Error("missing service seed");
  await testDb().insert(WeeklySchedule).values({
    accountId: account.id,
    professionalId: professional.id,
    dayOfWeek: 1,
    startMinute: 540,
    endMinute: 780,
  });
  let time = Date.parse("2026-11-15T12:00:00Z");
  const phoneVerification = createPhoneVerificationService({
    repository: createPhoneVerificationRepository(
      testDb() as unknown as Parameters<
        typeof createPhoneVerificationRepository
      >[0],
    ),
    sender: { sendCode: () => Promise.resolve() },
    now: () => new Date(time),
    generateCode: () => "123456",
  });
  const bookings = createPublicBookingService({
    repository: createPublicBookingRepository(
      testDb() as unknown as Parameters<
        typeof createPublicBookingRepository
      >[0],
    ),
    phoneVerification,
    now: () => new Date(time),
  });
  const input = {
    slug: professional.slug,
    serviceId: catalog.id,
    clientName: "Juan",
    clientPhone: "5492984111222",
    startsAt: new Date("2026-11-16T12:00:00Z"),
  };
  await expect(bookings.create(input)).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
  });
  await bookings.requestCode(input);
  const { proofToken } = await bookings.verifyCode({
    ...input,
    code: "123456",
  });
  const other = await seedAccount("proof-other");
  await phoneVerification.requestCode(other.id, input.clientPhone);
  const foreign = await phoneVerification.verifyCode(
    other.id,
    input.clientPhone,
    "123456",
  );
  await expect(
    bookings.create({ ...input, proofToken: foreign.proofToken }),
  ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  expect(
    await testDb()
      .select()
      .from(Booking)
      .where(eq(Booking.accountId, account.id)),
  ).toHaveLength(0);
  const first = await bookings.create({ ...input, proofToken });
  // BOOK-001: a proven retry of the same slot gets its own link back, no duplicate.
  await expect(bookings.create({ ...input, proofToken })).resolves.toEqual(
    first,
  );
  await bookings.create({
    ...input,
    proofToken,
    startsAt: new Date("2026-11-16T13:00:00Z"),
  });
  await expect(
    bookings.create({
      ...input,
      proofToken,
      startsAt: new Date("2026-11-16T14:00:00Z"),
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  time += 90 * 86_400_000;
  await expect(bookings.create({ ...input, proofToken })).rejects.toMatchObject(
    { code: "PRECONDITION_FAILED" },
  );
  expect(
    await testDb()
      .select()
      .from(Booking)
      .where(eq(Booking.accountId, account.id)),
  ).toHaveLength(2);
});
