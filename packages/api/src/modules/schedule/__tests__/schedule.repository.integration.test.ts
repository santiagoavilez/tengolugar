import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  closeTestDb,
  pgErrorCode,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createScheduleRepository } from "../schedule.repository";

const repo = () =>
  createScheduleRepository(
    testDb() as unknown as Parameters<typeof createScheduleRepository>[0],
  );

const monday = { dayOfWeek: 1, startMinute: 540, endMinute: 780 };
const exception = (day: number, note = "x") => ({
  kind: "break" as const,
  startsAt: new Date(`2026-12-${day}T10:00:00Z`),
  endsAt: new Date(`2026-12-${day}T11:00:00Z`),
  note,
});
const range = {
  from: new Date("2026-12-01T00:00:00Z"),
  to: new Date("2026-12-31T00:00:00Z"),
};

const seedTwoBarbers = async () => {
  const accA = await seedAccount("a");
  const accB = await seedAccount("b");
  const proA = await seedProfessional(accA.id, "pro-a");
  const proB = await seedProfessional(accB.id, "pro-b");
  return { accA, accB, proA, proB };
};

describe("schedule repository (real Postgres): account scoping", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  describe("weekly schedule", () => {
    it("listWeekly returns only the barber's own rows, ordered by day and start", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      await repo().replaceWeekly(accA.id, proA.id, [
        { dayOfWeek: 2, startMinute: 540, endMinute: 780 },
        monday,
      ]);
      await repo().replaceWeekly(accB.id, proB.id, [
        { dayOfWeek: 5, startMinute: 600, endMinute: 700 },
      ]);

      const rows = await repo().listWeekly(accA.id, proA.id);

      expect(rows.map((r) => r.dayOfWeek)).toEqual([1, 2]);
    });

    it("replaceWeekly never deletes another account's week", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      await repo().replaceWeekly(accB.id, proB.id, [monday]);

      await repo().replaceWeekly(accA.id, proA.id, []);

      expect(await repo().listWeekly(accB.id, proB.id)).toHaveLength(1);
    });

    it("a mismatched (account A, barber B) pair reads nothing and the FK rejects a write", async () => {
      const { accA, accB, proB } = await seedTwoBarbers();
      await repo().replaceWeekly(accB.id, proB.id, [monday]);

      expect(await repo().listWeekly(accA.id, proB.id)).toEqual([]);
      // The delete matched nothing, so B's week survives; the insert of an A row
      // for B's barber violates the composite FK (23503) and rolls everything back.
      const error = await repo()
        .replaceWeekly(accA.id, proB.id, [monday])
        .catch((e: unknown) => e);
      expect(pgErrorCode(error)).toBe("23503");
      expect(await repo().listWeekly(accB.id, proB.id)).toHaveLength(1);
    });

    it("replaceWeekly and listWeekly never touch another barber's week in the same account", async () => {
      const accA = await seedAccount("a");
      const first = await seedProfessional(accA.id, "first");
      const second = await seedProfessional(accA.id, "second");
      await repo().replaceWeekly(accA.id, second.id, [monday]);

      expect(await repo().listWeekly(accA.id, first.id)).toEqual([]);
      await repo().replaceWeekly(accA.id, first.id, []);

      expect(await repo().listWeekly(accA.id, second.id)).toHaveLength(1);
    });

    it("replaceWeekly replaces the caller's own week", async () => {
      const { accA, proA } = await seedTwoBarbers();
      await repo().replaceWeekly(accA.id, proA.id, [monday]);

      await repo().replaceWeekly(accA.id, proA.id, [
        { dayOfWeek: 3, startMinute: 600, endMinute: 900 },
        { dayOfWeek: 3, startMinute: 900, endMinute: 1080 },
      ]);

      const rows = await repo().listWeekly(accA.id, proA.id);
      expect(rows.map((r) => r.dayOfWeek)).toEqual([3, 3]);
    });

    it("replaceWeekly is atomic: a failing row keeps the previous week", async () => {
      const { accA, proA } = await seedTwoBarbers();
      await repo().replaceWeekly(accA.id, proA.id, [monday]);

      // The second row breaks the minute-range CHECK after the delete ran.
      const error = await repo()
        .replaceWeekly(accA.id, proA.id, [
          { dayOfWeek: 2, startMinute: 540, endMinute: 780 },
          { dayOfWeek: 2, startMinute: 900, endMinute: 900 },
        ])
        .catch((e: unknown) => e);

      expect(pgErrorCode(error)).toBe("23514");
      const rows = await repo().listWeekly(accA.id, proA.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject(monday);
    });
  });

  describe("exceptions", () => {
    it("listExceptions returns only the barber's own rows", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      await repo().insertException(accA.id, proA.id, exception(10, "A"));
      await repo().insertException(accB.id, proB.id, exception(10, "B"));

      const rows = await repo().listExceptions(
        accA.id,
        proA.id,
        range.from,
        range.to,
      );

      expect(rows.map((r) => r.note)).toEqual(["A"]);
    });

    it("listExceptions uses a half-open range: touching edges are excluded", async () => {
      const { accA, proA } = await seedTwoBarbers();
      await repo().insertException(accA.id, proA.id, exception(10));

      const touching = await repo().listExceptions(
        accA.id,
        proA.id,
        new Date("2026-12-10T11:00:00Z"),
        new Date("2026-12-10T12:00:00Z"),
      );
      const overlapping = await repo().listExceptions(
        accA.id,
        proA.id,
        new Date("2026-12-10T10:59:00Z"),
        new Date("2026-12-10T12:00:00Z"),
      );

      expect(touching).toEqual([]);
      expect(overlapping).toHaveLength(1);
    });

    it("deleteException never deletes another account's exception", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const b = await repo().insertException(accB.id, proB.id, exception(10));

      const deleted = await repo().deleteException(
        accA.id,
        proA.id,
        b?.id ?? "",
      );

      expect(deleted).toBe(false);
      expect(
        await repo().listExceptions(accB.id, proB.id, range.from, range.to),
      ).toHaveLength(1);
    });

    it("a mismatched (account A, barber B) pair matches nothing: both conditions are enforced", async () => {
      const { accA, accB, proB } = await seedTwoBarbers();
      const b = await repo().insertException(accB.id, proB.id, exception(10));

      expect(
        await repo().listExceptions(accA.id, proB.id, range.from, range.to),
      ).toEqual([]);
      expect(await repo().deleteException(accA.id, proB.id, b?.id ?? "")).toBe(
        false,
      );
    });

    it("deleteException never deletes a same-account exception of another barber", async () => {
      const accA = await seedAccount("a");
      const first = await seedProfessional(accA.id, "first");
      const second = await seedProfessional(accA.id, "second");
      const row = await repo().insertException(
        accA.id,
        second.id,
        exception(10),
      );

      expect(
        await repo().deleteException(accA.id, first.id, row?.id ?? ""),
      ).toBe(false);
      expect(
        await repo().deleteException(accA.id, second.id, row?.id ?? ""),
      ).toBe(true);
    });

    it("insertException rejects a barber that belongs to another account (composite FK)", async () => {
      const { accA, proB } = await seedTwoBarbers();

      const error = await repo()
        .insertException(accA.id, proB.id, exception(10))
        .catch((e: unknown) => e);

      expect(pgErrorCode(error)).toBe("23503");
    });
  });
});
