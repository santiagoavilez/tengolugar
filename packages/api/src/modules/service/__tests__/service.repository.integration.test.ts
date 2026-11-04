import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createServiceRepository } from "../service.repository";

const repo = () =>
  createServiceRepository(
    testDb() as unknown as Parameters<typeof createServiceRepository>[0],
  );
const corte = { name: "Corte", durationMin: 30, price: 8000 };

const seedTwoBarbers = async () => {
  const accA = await seedAccount("a");
  const accB = await seedAccount("b");
  const proA = await seedProfessional(accA.id, "pro-a");
  const proB = await seedProfessional(accB.id, "pro-b");
  return { accA, accB, proA, proB };
};

describe("service repository (real Postgres): account scoping", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("list returns only the barber's own services", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    await repo().insert(accA.id, proA.id, { ...corte, name: "A-corte" });
    await repo().insert(accB.id, proB.id, { ...corte, name: "B-corte" });

    const listA = await repo().list(accA.id, proA.id);

    expect(listA.map((s) => s.name)).toEqual(["A-corte"]);
  });

  it("update never modifies another account's service", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    const b = await repo().insert(accB.id, proB.id, corte);

    const result = await repo().update(accA.id, proA.id, b?.id ?? "", {
      price: 1,
      isActive: false,
    });

    expect(result).toBeNull();
    const [untouched] = await repo().list(accB.id, proB.id);
    expect(untouched).toMatchObject({ price: 8000, isActive: true });
  });

  it("a mismatched (account, barber) pair matches nothing: the accountId condition is enforced", async () => {
    const { accA, accB, proB } = await seedTwoBarbers();
    const b = await repo().insert(accB.id, proB.id, corte);

    expect(await repo().list(accA.id, proB.id)).toEqual([]);
    expect(
      await repo().update(accA.id, proB.id, b?.id ?? "", { price: 1 }),
    ).toBeNull();
  });

  it("update applies to the owner's own service", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const s = await repo().insert(accA.id, proA.id, corte);

    const updated = await repo().update(accA.id, proA.id, s?.id ?? "", {
      price: 9000,
    });

    expect(updated?.price).toBe(9000);
  });

  it("insert rejects a barber that belongs to another account (composite FK)", async () => {
    const { accA, proB } = await seedTwoBarbers();

    await expect(repo().insert(accA.id, proB.id, corte)).rejects.toThrow();
  });
});
