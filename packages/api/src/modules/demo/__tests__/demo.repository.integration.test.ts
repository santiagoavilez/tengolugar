import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  Account,
  Booking,
  ClientNote,
  count,
  eq,
  Notification,
  PhoneVerificationCode,
  PhoneVerificationProof,
  Professional,
  PushSubscription,
  WaitlistEntry,
} from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { buildDemoSeed } from "../demo-seed";
import { createDemoRepository, DemoSlugTakenError } from "../demo.repository";

const repo = () =>
  createDemoRepository(
    testDb() as unknown as Parameters<typeof createDemoRepository>[0],
  );
const NOW = new Date("2026-11-10T06:00:00Z");
const total = async (
  table:
    | typeof Account
    | typeof Booking
    | typeof Notification
    | typeof WaitlistEntry,
) => {
  const [row] = await testDb().select({ n: count() }).from(table);
  return row?.n;
};

describe("demo repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("deletes verification rows only for the replaced demo account", async () => {
    const seed = buildDemoSeed(NOW);
    const { accountId } = await repo().replaceDemoAccount("user_demo", seed);
    const other = await seedAccount("verification-other");
    for (const id of [accountId, other.id]) {
      await testDb().insert(PhoneVerificationCode).values({
        accountId: id,
        phone: "5492984111222",
        codeHash: "hash",
        expiresAt: NOW,
      });
      await testDb().insert(PhoneVerificationProof).values({
        accountId: id,
        phone: "5492984111222",
        tokenHash: "hash",
        expiresAt: NOW,
      });
    }
    await repo().replaceDemoAccount("user_demo", seed);
    expect(await testDb().select().from(PhoneVerificationCode)).toHaveLength(1);
    expect(await testDb().select().from(PhoneVerificationProof)).toEqual([
      expect.objectContaining({ accountId: other.id }),
    ]);
  });

  it("seeds the demo account, and a second reset replaces it instead of adding", async () => {
    const seed = buildDemoSeed(NOW);

    await repo().replaceDemoAccount("user_demo", seed);
    const { accountId } = await repo().replaceDemoAccount("user_demo", seed);

    expect(await total(Account)).toBe(1);
    expect(await total(Booking)).toBe(seed.bookings.length);
    expect(await total(WaitlistEntry)).toBe(2);
    expect(await total(Notification)).toBe(3);
    const professional = await testDb().query.Professional.findFirst({
      where: eq(Professional.accountId, accountId),
    });
    expect(professional).toMatchObject({
      slug: "demo",
      clerkUserId: "user_demo",
    });
  });

  it("drops what visitors left behind, push subscriptions included", async () => {
    const { accountId } = await repo().replaceDemoAccount(
      "user_demo",
      buildDemoSeed(NOW),
    );
    const professional = await testDb().query.Professional.findFirst({
      where: eq(Professional.accountId, accountId),
    });
    await testDb()
      .insert(PushSubscription)
      .values({
        accountId,
        professionalId: professional?.id ?? "",
        endpoint: "https://push.example/visitor",
        p256dh: "k",
        auth: "a",
      });
    await testDb()
      .insert(ClientNote)
      .values({
        accountId,
        professionalId: professional?.id ?? "",
        clientKey: "name:visitor",
        note: "Visitor note",
      });

    await repo().replaceDemoAccount("user_demo", buildDemoSeed(NOW));

    const [subs] = await testDb().select({ n: count() }).from(PushSubscription);
    expect(subs?.n).toBe(0);
    expect(await testDb().select().from(ClientNote)).toEqual([]);
  });

  it("refuses to take the demo slug from a real barber, and changes nothing", async () => {
    const account = await seedAccount("real");
    await seedProfessional(account.id, "demo");

    await expect(
      repo().replaceDemoAccount("user_demo", buildDemoSeed(NOW)),
    ).rejects.toBeInstanceOf(DemoSlugTakenError);
    expect(await total(Account)).toBe(1);
    expect(await total(Booking)).toBe(0);
  });

  it("refuses to wipe a user who is not the demo barber, and changes nothing", async () => {
    // DEMO_CLERK_USER_ID pointing at a real user: their account is not a demo.
    const account = await seedAccount("demo");
    await seedProfessional(account.id, "real-barber");

    await expect(
      repo().replaceDemoAccount("user_demo", buildDemoSeed(NOW)),
    ).rejects.toBeInstanceOf(DemoSlugTakenError);
    expect(await total(Account)).toBe(1);
    expect(await testDb().select().from(Professional)).toHaveLength(1);
  });

  it("seeds only once when two first visitors arrive together", async () => {
    const seed = buildDemoSeed(NOW);
    const results = await Promise.all([
      repo().seedDemoAccountIfMissing("user_demo", seed),
      repo().seedDemoAccountIfMissing("user_demo", seed),
    ]);

    expect(results.filter((result) => result.seeded)).toHaveLength(1);
    expect(await total(Account)).toBe(1);
    expect(await total(Booking)).toBe(seed.bookings.length);
  });
});
