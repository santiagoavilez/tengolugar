import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { uniqueViolation } from "../../../lib/pg-errors";
import { createPhotoDeletionRepository } from "../../photo-deletion/photo-deletion.repository";
import { createGalleryRepository } from "../gallery.repository";

const repo = () =>
  createGalleryRepository(
    testDb() as unknown as Parameters<typeof createGalleryRepository>[0],
  );

const pending = async () =>
  (
    await createPhotoDeletionRepository(
      testDb() as unknown as Parameters<
        typeof createPhotoDeletionRepository
      >[0],
    ).listPending(50)
  ).map((p) => p.publicId);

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
    ).rejects.toSatisfy(
      (e) =>
        uniqueViolation(e)?.constraint === "professional_photo_public_id_key",
    );
  });

  it("removes only the barber's own photo", async () => {
    const a = await seedBarber("a");
    const photo = await repo().insert(
      a.accountId,
      a.professionalId,
      "x/gallery/1",
    );

    expect(
      await repo().remove(a.accountId, a.professionalId, photo.id, "x/"),
    ).toEqual({ ...photo, queued: true });
    expect(
      await repo().remove(a.accountId, a.professionalId, photo.id, "x/"),
    ).toBe(null);
  });

  it("queues the removed file in the same transaction, only inside the prefix", async () => {
    const a = await seedBarber("a");
    const mine = await repo().insert(a.accountId, a.professionalId, "x/g/1");
    const seeded = await repo().insert(a.accountId, a.professionalId, "s/g/1");

    await repo().remove(a.accountId, a.professionalId, mine.id, "x/");
    expect(
      await repo().remove(a.accountId, a.professionalId, seeded.id, "x/"),
    ).toMatchObject({ queued: false });

    expect(await pending()).toEqual(["x/g/1"]);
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
      expect(await repo().remove(accountId, professionalId, photo.id, "")).toBe(
        null,
      );
    }
    expect(await repo().count(a.accountId, a.professionalId)).toBe(1);
    expect(await pending()).toEqual([]);
  });
});
