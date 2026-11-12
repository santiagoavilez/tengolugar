import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createGalleryRepository } from "../gallery.repository";

const repo = () =>
  createGalleryRepository(
    testDb() as unknown as Parameters<typeof createGalleryRepository>[0],
  );

const seedBarber = async (key: string) => {
  const account = await seedAccount(key);
  const professional = await seedProfessional(account.id, key);
  return { accountId: account.id, professionalId: professional.id };
};

describe("gallery repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("adds, counts and lists newest first", async () => {
    const a = await seedBarber("a");
    await repo().insert(a.accountId, a.professionalId, "x/gallery/1");
    await repo().insert(a.accountId, a.professionalId, "x/gallery/2");

    expect(await repo().count(a.accountId, a.professionalId)).toBe(2);
    const listed = await repo().list(a.accountId, a.professionalId);
    expect(listed.map((p) => p.publicId)).toEqual([
      "x/gallery/2",
      "x/gallery/1",
    ]);
  });

  it("stores a public id once", async () => {
    const a = await seedBarber("a");
    await repo().insert(a.accountId, a.professionalId, "x/gallery/1");
    await expect(
      repo().insert(a.accountId, a.professionalId, "x/gallery/1"),
    ).rejects.toMatchObject({
      code: "23505",
      constraint: "professional_photo_public_id_key",
    });
  });

  it("removes only the barber's own photo", async () => {
    const a = await seedBarber("a");
    const photo = await repo().insert(
      a.accountId,
      a.professionalId,
      "x/gallery/1",
    );

    expect(
      await repo().remove(a.accountId, a.professionalId, photo.id),
    ).toEqual(photo);
    expect(await repo().remove(a.accountId, a.professionalId, photo.id)).toBe(
      null,
    );
  });

  it("scopes every query by account and barber", async () => {
    const a = await seedBarber("a");
    const b = await seedBarber("b");
    const sameShop = await seedProfessional(a.accountId, "a2");
    const photo = await repo().insert(
      a.accountId,
      a.professionalId,
      "x/gallery/1",
    );
    await repo().insert(a.accountId, sameShop.id, "x/gallery/other");

    // Another account, another barber of the same account, a mismatched pair.
    for (const [accountId, professionalId] of [
      [b.accountId, b.professionalId],
      [a.accountId, sameShop.id],
      [b.accountId, a.professionalId],
    ] as const) {
      const listed = await repo().list(accountId, professionalId);
      expect(listed.map((p) => p.id)).not.toContain(photo.id);
      expect(await repo().remove(accountId, professionalId, photo.id)).toBe(
        null,
      );
    }
    expect(await repo().count(a.accountId, a.professionalId)).toBe(1);
  });
});
