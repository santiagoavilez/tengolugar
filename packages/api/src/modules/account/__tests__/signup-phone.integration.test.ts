import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import {
  Account,
  eq,
  Professional,
  SignupPhoneCode,
  SignupPhoneProof,
  TrialPhone,
} from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createPhoneVerificationService } from "../../phone-verification/phone-verification.service";
import { createSignupPhoneRepository } from "../../signup-phone/signup-phone.repository";
import { createAccountRepository } from "../account.repository";

const now = new Date("2030-01-15T12:00:00Z");
const input = {
  name: "Juan",
  slug: "juan",
  whatsapp: "5492984123456",
  locationAddress: "Roca 123",
  city: "Roca",
  province: "Río Negro",
  photoPublicId: "photo",
};
const db = () =>
  testDb() as unknown as Parameters<typeof createAccountRepository>[0];
const repo = () => createAccountRepository(db(), () => now);
beforeAll(setupTestDb);
afterAll(closeTestDb);
beforeEach(async () => {
  await truncateAll();
  await testDb().delete(TrialPhone);
  await testDb().delete(SignupPhoneCode);
  await testDb().delete(SignupPhoneProof);
});

it("grants a new number exactly fourteen days and persists its claim", async () => {
  const { account } = await repo().onboard("user_1", input, true);
  expect(account.accessStatus).toBe("trial");
  expect(account.accessUntil).toEqual(
    new Date(now.getTime() + 14 * 86_400_000),
  );
  expect(
    await testDb().select({ phone: TrialPhone.phone }).from(TrialPhone),
  ).toEqual([{ phone: input.whatsapp }]);
});
it("puts a claimed number on Free immediately (trial already over)", async () => {
  await testDb().insert(TrialPhone).values({ phone: input.whatsapp });
  const { account } = await repo().onboard("user_1", input, true);
  expect(account).toMatchObject({
    accessStatus: "trial",
    accessUntil: now,
  });
  expect(await testDb().select().from(TrialPhone)).toHaveLength(1);
});
it("gives exactly one trial to concurrent signups for one number", async () => {
  const rows = await Promise.all([
    repo().onboard("user_a", { ...input, slug: "barber-a" }, true),
    repo().onboard("user_b", { ...input, slug: "barber-b" }, true),
  ]);
  // One wins fourteen days; the other's trial ends at once (Free).
  expect(
    rows.map(({ account }) => account.accessUntil.getTime()).sort(),
  ).toEqual([now.getTime(), now.getTime() + 14 * 86_400_000]);
  expect(await testDb().select().from(TrialPhone)).toHaveLength(1);
  expect(await testDb().select().from(Account)).toHaveLength(2);
});
it("keeps the claim after account deletion", async () => {
  const { account } = await repo().onboard("user_a", input, true);
  await testDb()
    .delete(Professional)
    .where(eq(Professional.accountId, account.id));
  await testDb().delete(Account).where(eq(Account.id, account.id));
  expect(await testDb().select().from(TrialPhone)).toHaveLength(1);
  const next = await repo().onboard("user_b", input, true);
  expect(next.account.accessUntil).toEqual(now);
});
it("demo neither claims a number nor loses its trial", async () => {
  await testDb().insert(TrialPhone).values({ phone: input.whatsapp });
  const { account } = await repo().onboard("demo", input, false);
  expect(account.accessStatus).toBe("trial");
  expect(await testDb().select().from(TrialPhone)).toHaveLength(1);
});
it("a demo onboarding never creates a trial claim", async () => {
  const { account } = await repo().onboard("demo", input, false);
  expect(account.accessStatus).toBe("trial");
  expect(await testDb().select().from(TrialPhone)).toHaveLength(0);
});
it("a proof proves only its own Clerk user and number", async () => {
  const token = "proof-token";
  await testDb()
    .insert(SignupPhoneProof)
    .values({
      clerkUserId: "user_a",
      phone: input.whatsapp,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(now.getTime() + 60_000),
    });
  const service = createPhoneVerificationService({
    repository: createSignupPhoneRepository(db()),
    sender: { sendCode: () => Promise.resolve() },
    now: () => now,
  });
  expect(await service.isVerified("user_a", input.whatsapp, token)).toBe(true);
  expect(await service.isVerified("user_b", input.whatsapp, token)).toBe(false);
  expect(await service.isVerified("user_a", "5491112345678", token)).toBe(
    false,
  );
  expect(await testDb().select().from(SignupPhoneProof)).toHaveLength(1);
});
it("editing the number claims it without changing access", async () => {
  const created = await repo().onboard("user_a", input, true);
  const result = await repo().editProfile(
    created.account.id,
    created.professional.id,
    { ...input, whatsapp: "5491112345678", bio: null, locationName: null },
    true,
  );
  expect(result?.professional.whatsapp).toBe("5491112345678");
  expect(result?.account.accessStatus).toBe(created.account.accessStatus);
  expect(result?.account.accessUntil).toEqual(created.account.accessUntil);
  expect(await testDb().select().from(TrialPhone)).toHaveLength(2);
});
it("the generated backfill claims existing valid numbers without changing access", async () => {
  const existing = await seedAccount("legacy");
  const barber = await seedProfessional(existing.id, "legacy");
  await testDb()
    .update(Professional)
    .set({ whatsapp: input.whatsapp })
    .where(eq(Professional.id, barber.id));
  const folder = new URL("../../../../../db/migrations/", import.meta.url);
  const source = readdirSync(folder)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => readFileSync(new URL(name, folder), "utf8"))
    .find((sql) => /INSERT INTO "?trial_phone"?/i.test(sql));
  expect(source).toBeDefined();
  const backfill = source?.match(/INSERT INTO "?trial_phone"?[\s\S]*?;/i)?.[0];
  if (!backfill)
    throw new Error("Generated trial_phone backfill migration is missing");
  await testDb().execute(backfill);
  await testDb().execute(backfill);
  expect(
    await testDb().select({ phone: TrialPhone.phone }).from(TrialPhone),
  ).toEqual([{ phone: input.whatsapp }]);
  expect((await testDb().select().from(Account))[0]?.accessUntil).toEqual(
    existing.accessUntil,
  );
});

it("an unproven onboarding neither claims the number nor loses its trial", async () => {
  await testDb().insert(TrialPhone).values({ phone: "5491112345678" });
  const { account } = await repo().onboard("user_1", input, false);
  expect(account.accessStatus).toBe("trial");
  expect(await testDb().select().from(TrialPhone)).toEqual([
    expect.objectContaining({ phone: "5491112345678" }),
  ]);
});

it("an unproven edit never claims the new number", async () => {
  const created = await repo().onboard("user_a", input, true);
  await repo().editProfile(
    created.account.id,
    created.professional.id,
    {
      name: "Juan",
      whatsapp: "5491112345678",
      bio: null,
      locationName: null,
      locationAddress: "Roca 123",
      city: "Roca",
      province: "Río Negro",
    },
    false,
  );
  const phones = (await testDb().select().from(TrialPhone)).map((r) => r.phone);
  expect(phones).toEqual([input.whatsapp]);
});
