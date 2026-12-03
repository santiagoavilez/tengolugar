import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Account, count, PhotoDeletion, Professional } from "@acme/db";
import {
  closeTestDb,
  pgErrorCode,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createAccountRepository } from "../account.repository";

const pending = async () =>
  (await testDb().select().from(PhotoDeletion)).map((p) => p.publicId);

const repo = () =>
  createAccountRepository(
    testDb() as unknown as Parameters<typeof createAccountRepository>[0],
  );
const input = {
  name: "Juan",
  slug: "juan",
  whatsapp: "5492984123456",
  locationAddress: "Roca 123",
  city: "General Roca",
  province: "Río Negro",
  photoPublicId: "dev/professionals/user_1/abc",
  bio: "Cortes clasicos",
};

const totals = async () => {
  const [a] = await testDb().select({ n: count() }).from(Account);
  const [p] = await testDb().select({ n: count() }).from(Professional);
  return { accounts: a?.n, professionals: p?.n };
};

describe("account repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("keeps locality NULL for legacy accounts without backfilling", async () => {
    const account = await seedAccount("legacy");
    expect(account).toMatchObject({ city: null, province: null });
  });

  it("never resolves a shop account as an individual context, even when the caller owns it (TEN-004)", async () => {
    const [shop] = await testDb()
      .insert(Account)
      .values({
        kind: "shop",
        clerkOrgId: "org_synthetic",
        ownerClerkUserId: "user_1",
        name: "Synthetic shop",
      })
      .returning();
    if (!shop) throw new Error("shop seed failed");
    await testDb().insert(Professional).values({
      accountId: shop.id,
      clerkUserId: "user_1",
      slug: "synthetic-shop-pro",
      name: "Synthetic",
    });

    expect(await repo().findContextByClerkUserId("user_1")).toBeNull();
  });

  it("onboard creates the individual account and its professional, found by Clerk user", async () => {
    await repo().onboard("user_1", { ...input, locationName: "Centro" }, false);

    const ctx = await repo().findContextByClerkUserId("user_1");
    expect(ctx?.account).toMatchObject({
      kind: "individual",
      ownerClerkUserId: "user_1",
      locationName: "Centro",
      locationAddress: "Roca 123",
      city: "General Roca",
      province: "Río Negro",
      timezone: "America/Argentina/Buenos_Aires",
    });
    expect(ctx?.professional).toMatchObject({
      slug: "juan",
      whatsapp: "5492984123456",
      photoPublicId: "dev/professionals/user_1/abc",
      bio: "Cortes clasicos",
      clerkUserId: "user_1",
      accountId: ctx?.account.id,
    });
    expect(await repo().findContextByClerkUserId("user_2")).toBeNull();
  });

  it("onboard is atomic: a taken slug leaves no orphan account", async () => {
    const other = await seedAccount("other");
    await seedProfessional(other.id, "juan");
    const before = await totals();

    await expect(repo().onboard("user_1", input, false)).rejects.toSatisfy(
      (e) =>
        (e as { cause?: { code?: string } }).cause?.code === "23505" ||
        (e as { code?: string }).code === "23505",
    );

    expect(await totals()).toEqual(before);
    expect(await repo().findContextByClerkUserId("user_1")).toBeNull();
  });

  it("isSlugTaken sees a slug across accounts", async () => {
    await repo().onboard("user_1", input, false);

    expect(await repo().isSlugTaken("juan")).toBe(true);
    expect(await repo().isSlugTaken("otro")).toBe(false);
  });

  it("a second onboarding for the same Clerk user is rejected", async () => {
    await repo().onboard("user_1", input, false);

    await expect(
      repo().onboard("user_1", { ...input, slug: "juan-2" }, false),
    ).rejects.toThrow();
    expect((await totals()).accounts).toBe(1);
  });

  it("updates only touch the given account and professional", async () => {
    const a = await repo().onboard("user_a", { ...input, slug: "a" }, false);
    const b = await repo().onboard("user_b", { ...input, slug: "b" }, false);

    await repo().updateProfessional(a.account.id, a.professional.id, {
      name: "A2",
    });
    await repo().updateAccount(a.account.id, { slotStepMin: 15 });
    // Cross-account: B's professional id with A's account id matches nothing.
    expect(
      await repo().updateProfessional(a.account.id, b.professional.id, {
        name: "hack",
      }),
    ).toBeNull();

    const ctxB = await repo().findContextByClerkUserId("user_b");
    expect(ctxB?.professional.name).toBe("Juan");
    expect(ctxB?.account.slotStepMin).toBe(30);
    expect(
      (await repo().findContextByClerkUserId("user_a"))?.professional.name,
    ).toBe("A2");
  });

  it("editProfile updates the account and professional together, never the slug", async () => {
    const a = await repo().onboard(
      "user_a",
      {
        ...input,
        locationName: "Barbería",
      },
      false,
    );

    await repo().editProfile(a.account.id, a.professional.id, {
      name: "Juan Pérez",
      whatsapp: "5492994000000",
      locationAddress: "Mitre 50",
      city: "General Roca",
      province: "Río Negro",
      locationName: null,
      bio: null,
    });

    const ctx = await repo().findContextByClerkUserId("user_a");
    expect(ctx?.account).toMatchObject({
      name: "Juan Pérez",
      locationAddress: "Mitre 50",
      city: "General Roca",
      province: "Río Negro",
      locationName: null,
    });
    expect(ctx?.professional).toMatchObject({
      name: "Juan Pérez",
      whatsapp: "5492994000000",
      bio: null,
      slug: "juan",
    });
  });

  it("editProfile and replacePhoto match nothing across accounts", async () => {
    const a = await repo().onboard("user_a", { ...input, slug: "a" }, false);
    const b = await repo().onboard("user_b", { ...input, slug: "b" }, false);
    const edit = {
      name: "hack",
      whatsapp: "5492994000000",
      locationAddress: "x",
      city: "General Roca",
      province: "Río Negro",
      locationName: null,
      bio: null,
    };

    expect(
      await repo().editProfile(a.account.id, b.professional.id, edit),
    ).toBeNull();
    expect(
      await repo().replacePhoto(a.account.id, b.professional.id, "x", ""),
    ).toBeNull();
    // Atomic: the account half of the edit did not stick either.
    expect(
      (await repo().findContextByClerkUserId("user_a"))?.account.name,
    ).toBe("Juan");
  });

  it("updateDeposit saves the opt-in, terms and hold together, scoped to the tenant", async () => {
    const account = await seedAccount("deposit");
    const professional = await seedProfessional(account.id, "deposit");
    const other = await seedAccount("other");
    const on = {
      depositMode: "transfer" as const,
      depositAmount: 5000,
      transferAlias: "ana.unas",
      holdMinutes: 60,
      savedMode: "off" as const,
    };

    const saved = await repo().updateDeposit(account.id, professional.id, on);
    expect(saved).toMatchObject({
      professional: {
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
      },
      account: { holdMinutes: 60 },
    });
    expect(
      await repo().updateDeposit(other.id, professional.id, on),
    ).toBeNull();

    const off = await repo().updateDeposit(account.id, professional.id, {
      ...on,
      depositMode: "off",
      depositAmount: null,
      transferAlias: null,
      savedMode: "transfer",
    });
    expect(off).toMatchObject({
      professional: {
        depositMode: "off",
        depositAmount: null,
        transferAlias: null,
      },
    });
  });

  it("updateDeposit refuses a save from a screen that still shows the old mode", async () => {
    const account = await seedAccount("stale");
    const professional = await seedProfessional(account.id, "stale");
    const on = {
      depositMode: "transfer" as const,
      depositAmount: 5000,
      transferAlias: "ana.unas",
      holdMinutes: 60,
      savedMode: "off" as const,
    };
    await repo().updateDeposit(account.id, professional.id, on);

    // A tab opened while deposits were off saves new terms with the switch off.
    expect(
      await repo().updateDeposit(account.id, professional.id, {
        ...on,
        depositMode: "off",
        depositAmount: 7000,
      }),
    ).toBe("mode_changed");
    const [row] = await testDb().select().from(Professional);
    expect(row).toMatchObject({ depositMode: "transfer", depositAmount: 5000 });
  });

  it("the database refuses enabled deposits without an amount and an alias", async () => {
    const account = await seedAccount("check");
    const professional = await seedProfessional(account.id, "check");

    await expect(
      repo().updateDeposit(account.id, professional.id, {
        depositMode: "transfer" as const,
        depositAmount: 5000,
        transferAlias: "  ",
        holdMinutes: 30,
        savedMode: "off",
      }),
    ).rejects.toSatisfy((error) => pgErrorCode(error) === "23514");
    const [row] = await testDb().select().from(Professional);
    expect(row?.depositMode).toBe("off");
  });

  it("replacePhoto returns the photo it replaced", async () => {
    const a = await repo().onboard("user_a", input, false);

    const result = await repo().replacePhoto(
      a.account.id,
      a.professional.id,
      "dev/professionals/user_1/new",
      "dev/professionals/user_1/",
    );

    expect(result?.previous).toBe("dev/professionals/user_1/abc");
    expect(result?.queued).toBe(true);
    expect(result?.professional.photoPublicId).toBe(
      "dev/professionals/user_1/new",
    );
    expect(await pending()).toEqual(["dev/professionals/user_1/abc"]);
  });

  it("replacePhoto queues nothing outside the prefix or for the same photo", async () => {
    const a = await repo().onboard("user_a", input, false);

    expect(
      await repo().replacePhoto(
        a.account.id,
        a.professional.id,
        "dev/professionals/user_1/abc",
        "dev/professionals/user_1/",
      ),
    ).toMatchObject({ queued: false });
    expect(
      await repo().replacePhoto(
        a.account.id,
        a.professional.id,
        "dev/professionals/user_1/new",
        "other/",
      ),
    ).toMatchObject({ queued: false });
    expect(await pending()).toEqual([]);
  });
});
