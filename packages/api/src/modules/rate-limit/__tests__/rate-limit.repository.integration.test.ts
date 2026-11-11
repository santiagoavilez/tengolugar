import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  closeTestDb,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createRateLimitRepository } from "../rate-limit.repository";

const repo = () =>
  createRateLimitRepository(
    testDb() as unknown as Parameters<typeof createRateLimitRepository>[0],
  );
const hour = new Date("2030-01-01T10:00:00Z");
const nextHour = new Date("2030-01-01T11:00:00Z");

describe("rate limit repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("counts every concurrent hit of the same key and window exactly once", async () => {
    const counts = await Promise.all(
      Array.from({ length: 8 }, () => repo().hit("booking:1.2.3.4", hour)),
    );

    expect(counts.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("keeps separate counts per key and per window", async () => {
    await repo().hit("booking:1.2.3.4", hour);

    expect(await repo().hit("booking:5.6.7.8", hour)).toBe(1);
    expect(await repo().hit("booking:1.2.3.4", nextHour)).toBe(1);
    expect(await repo().hit("booking:1.2.3.4", hour)).toBe(2);
  });

  it("deletes only the windows that started before the given moment", async () => {
    await repo().hit("booking:1.2.3.4", hour);
    await repo().hit("booking:1.2.3.4", nextHour);

    expect(await repo().deleteBefore(nextHour)).toBe(1);
    expect(await repo().hit("booking:1.2.3.4", hour)).toBe(1);
    expect(await repo().hit("booking:1.2.3.4", nextHour)).toBe(2);
  });
});
