import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Booking } from "../../schema";
import {
  closeTestDb,
  pgErrorCode,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "../../testing/harness";

const at = (hhmm: string) => new Date(`2030-01-07T${hhmm}:00.000Z`);

describe("booking_no_overlap (real migrations on Postgres)", () => {
  let accountId: string;
  let professionalId: string;

  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(async () => {
    await truncateAll();
    accountId = (await seedAccount()).id;
    professionalId = (await seedProfessional(accountId)).id;
  });

  const book = (
    over: Partial<Parameters<typeof seedBooking>[2]> & {
      from: string;
      to: string;
    },
  ) =>
    seedBooking(accountId, professionalId, {
      startsAt: at(over.from),
      endsAt: at(over.to),
      ...over,
    });

  it("rejects an overlapping active booking (confirmed vs pending_deposit)", async () => {
    await book({ from: "10:00", to: "11:00", status: "confirmed" });
    await expect(
      book({ from: "10:30", to: "11:30", status: "pending_deposit" }),
    ).rejects.toSatisfy((e) => pgErrorCode(e) === "23P01");
  });

  it("lets a block booking block an appointment", async () => {
    await book({
      from: "10:00",
      to: "12:00",
      kind: "block",
      status: "confirmed",
    });
    await expect(book({ from: "11:00", to: "11:30" })).rejects.toSatisfy(
      (e) => pgErrorCode(e) === "23P01",
    );
  });

  it("allows back-to-back bookings (end == next start)", async () => {
    await book({ from: "10:00", to: "11:00" });
    await expect(book({ from: "11:00", to: "12:00" })).resolves.toBeDefined();
  });

  it.each(["cancelled", "completed", "no_show"] as const)(
    "allows overlap with a %s booking",
    async (status) => {
      await book({ from: "10:00", to: "11:00", status });
      await expect(book({ from: "10:00", to: "11:00" })).resolves.toBeDefined();
    },
  );

  it("allows the same time for a different professional", async () => {
    const other = await seedProfessional(accountId, "other");
    await book({ from: "10:00", to: "11:00" });
    await expect(
      seedBooking(accountId, other.id, {
        startsAt: at("10:00"),
        endsAt: at("11:00"),
      }),
    ).resolves.toBeDefined();
  });

  it("rejects reviving a cancelled booking into an overlap", async () => {
    await book({ from: "10:00", to: "11:00" });
    const cancelled = await book({
      from: "10:00",
      to: "11:00",
      status: "cancelled",
    });
    await expect(
      testDb()
        .update(Booking)
        .set({ status: "confirmed" })
        .where(eq(Booking.id, cancelled.id)),
    ).rejects.toSatisfy((e) => pgErrorCode(e) === "23P01");
  });

  it("lets exactly one of 10 parallel overlapping inserts win", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        book({
          from: "10:00",
          to: i % 2 ? "11:00" : "10:45",
          status: "pending_deposit",
        }),
      ),
    );
    const failed = results.filter((r) => r.status === "rejected");
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(failed).toHaveLength(9);
    for (const r of failed) {
      expect(pgErrorCode(r.reason)).toBe("23P01");
    }
  });

  it("rejects ends_at <= starts_at (CHECK)", async () => {
    await expect(book({ from: "11:00", to: "10:00" })).rejects.toSatisfy(
      (e) => pgErrorCode(e) === "23514",
    );
  });
});
