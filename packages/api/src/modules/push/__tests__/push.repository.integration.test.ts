import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createPushRepository } from "../push.repository";

const repo = () =>
  createPushRepository(
    testDb() as unknown as Parameters<typeof createPushRepository>[0],
  );
const DEVICE = {
  endpoint: "https://push.example/1",
  p256dh: "key-1",
  auth: "auth-1",
};

const seedTwoBarbers = async () => {
  const accA = await seedAccount("a");
  const accB = await seedAccount("b");
  const proA = await seedProfessional(accA.id, "pro-a");
  const proB = await seedProfessional(accB.id, "pro-b");
  return { accA, accB, proA, proB };
};

describe("push repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("lists only the barber's own active devices", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    await repo().upsert(accA.id, proA.id, DEVICE);
    await repo().upsert(accB.id, proB.id, {
      ...DEVICE,
      endpoint: "https://push.example/b",
    });

    expect(await repo().listActive(accA.id, proA.id)).toEqual([DEVICE]);
  });

  it("the same browser (same keys) re-subscribing moves the row and reactivates it", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    await repo().upsert(accA.id, proA.id, DEVICE);
    await repo().deactivate(accA.id, proA.id, DEVICE.endpoint);

    expect(await repo().upsert(accB.id, proB.id, DEVICE)).toBe(true);

    expect(await repo().listActive(accA.id, proA.id)).toEqual([]);
    expect(await repo().listActive(accB.id, proB.id)).toEqual([DEVICE]);
  });

  it("a known endpoint with other keys cannot take over the device", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    await repo().upsert(accA.id, proA.id, DEVICE);

    const saved = await repo().upsert(accB.id, proB.id, {
      ...DEVICE,
      p256dh: "attacker",
      auth: "attacker",
    });

    expect(saved).toBe(false);

    expect(await repo().listActive(accA.id, proA.id)).toEqual([DEVICE]);
    expect(await repo().listActive(accB.id, proB.id)).toEqual([]);
  });

  it("only the owner can turn a device off", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    await repo().upsert(accA.id, proA.id, DEVICE);

    await repo().deactivate(accB.id, proB.id, DEVICE.endpoint);

    expect(await repo().listActive(accA.id, proA.id)).toEqual([DEVICE]);
  });
});
