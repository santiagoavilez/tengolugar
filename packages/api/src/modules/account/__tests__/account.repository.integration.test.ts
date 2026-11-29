import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Account, count, PhotoDeletion, Professional } from "@acme/db";
import {
  closeTestDb,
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

  it("persists deposit settings, leaves omitted values alone, and clears explicit nulls", async () => {
    const account = await seedAccount("deposit");
    const professional = await seedProfessional(account.id, "deposit");
    const details = { ...input, locationName: null, bio: null };
    const edit = (settings: {
      depositAmount?: number | null;
      transferAlias?: string | null;
    }) =>
      repo().editProfile(account.id, professional.id, {
        ...details,
        ...settings,
      });
    const terms = { depositAmount: 5000, transferAlias: "ana.unas" };
    const cleared = { depositAmount: null, transferAlias: null };

    expect((await edit(terms))?.professional).toMatchObject(terms);
    expect((await edit({}))?.professional).toMatchObject(terms);
    expect((await edit(cleared))?.professional).toMatchObject(cleared);
    expect((await testDb().select().from(Professional))[0]).toMatchObject(
      cleared,
    );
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
