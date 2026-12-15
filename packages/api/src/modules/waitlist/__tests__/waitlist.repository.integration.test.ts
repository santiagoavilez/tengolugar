import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Booking, eq, WaitlistEntry, WaitlistNotice } from "@acme/db";
import {
  closeTestDb,
  pgErrorCode,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import type { NewWaitlistEntry } from "../waitlist.repository";
import { createWaitlistRepository } from "../waitlist.repository";

const repo = () =>
  createWaitlistRepository(
    testDb() as unknown as Parameters<typeof createWaitlistRepository>[0],
  );
// The repository takes explicit instants (never the clock), so fixed dates are safe.
const NOW = new Date("2026-03-10T12:00:00Z");
const DAY = "2026-03-12";
const at = (h: number, d = 12) => new Date(Date.UTC(2026, 2, d, h));
const DEVICE = { endpoint: "https://push/1", p256dh: "k", auth: "a" };

const seed = async () => {
  const accA = await seedAccount("a");
  const accB = await seedAccount("b");
  const proA = await seedProfessional(accA.id, "pro-a");
  const proB = await seedProfessional(accB.id, "pro-b");
  const entry = (over: Partial<NewWaitlistEntry> = {}) => ({
    accountId: accA.id,
    professionalId: proA.id,
    clientName: "Ana",
    clientPhone: "5492984000001",
    preferredDate: null,
    preferredBand: "any" as const,
    device: null,
    expiresAt: at(0, 20),
    ...over,
  });
  return { accA, accB, proA, proB, entry };
};

const rowOf = async (id: string) => {
  const [row] = await testDb()
    .select()
    .from(WaitlistEntry)
    .where(eq(WaitlistEntry.id, id));
  return row;
};

describe("waitlist repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("finds an open entry of a phone only within that account and barber", async () => {
    const { accA, accB, proA, proB, entry } = await seed();
    const phone = entry().clientPhone;
    expect(await repo().hasOpenEntryForPhone(accA.id, proA.id, phone)).toBe(
      false,
    );

    await repo().upsertEntry(entry());
    expect(await repo().hasOpenEntryForPhone(accA.id, proA.id, phone)).toBe(
      true,
    );
    expect(await repo().hasOpenEntryForPhone(accB.id, proB.id, phone)).toBe(
      false,
    );
    expect(await repo().hasOpenEntryForPhone(accA.id, proB.id, phone)).toBe(
      false,
    );

    // A booked entry is closed: no longer open.
    await repo().markBooked(proA.id, phone);
    expect(await repo().hasOpenEntryForPhone(accA.id, proA.id, phone)).toBe(
      false,
    );
  });

  it("keeps one open entry per phone and barber: joining again replaces it", async () => {
    const { entry } = await seed();
    const first = await repo().upsertEntry(entry());
    const again = await repo().upsertEntry(
      entry({ clientName: "Ana P.", preferredDate: DAY, device: DEVICE }),
    );

    expect(again?.id).toBe(first?.id);
    expect(await rowOf(first?.id ?? "")).toMatchObject({
      clientName: "Ana P.",
      preferredDate: DAY,
      endpoint: DEVICE.endpoint,
      status: "active",
    });

    // A booked entry is closed: joining again opens a new one.
    await repo().markBooked(entry().professionalId, entry().clientPhone);
    const fresh = await repo().upsertEntry(entry());
    expect(fresh?.id).not.toBe(first?.id);
  });

  it("lists the barber's open, unexpired entries for the day (or any day), never another account's", async () => {
    const { accA, accB, proA, proB, entry } = await seed();
    const any = await repo().upsertEntry(entry());
    const thatDay = await repo().upsertEntry(
      entry({ clientPhone: "2", preferredDate: DAY }),
    );
    await repo().upsertEntry(
      entry({ clientPhone: "3", preferredDate: "2026-03-13" }),
    );
    await repo().upsertEntry(entry({ clientPhone: "4", expiresAt: NOW }));
    const booked = await repo().upsertEntry(entry({ clientPhone: "5" }));
    await repo().markBooked(proA.id, "5");
    await repo().upsertEntry(
      entry({ accountId: accB.id, professionalId: proB.id, clientPhone: "6" }),
    );

    const ids = (await repo().listOpen(accA.id, proA.id, DAY, NOW)).map(
      (r) => r.id,
    );
    expect(ids.sort()).toEqual([any?.id, thatDay?.id].sort());
    expect(ids).not.toContain(booked?.id);
    expect(
      await repo().findOpenEntry(accB.id, proB.id, any?.id ?? ""),
    ).toBeNull();
  });

  it("tells an entry about a slot once, and a failed push releases it and drops the device", async () => {
    const { accA, entry } = await seed();
    const e = await repo().upsertEntry(entry({ device: DEVICE }));
    const id = e?.id ?? "";

    const results = await Promise.all([
      repo().claimNotice(accA.id, id, at(13), "push", NOW),
      repo().claimNotice(accA.id, id, at(13), "push", NOW),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await rowOf(id)).toMatchObject({
      status: "notified",
      notifiedAt: NOW,
    });
    // Another slot is still news.
    expect(
      await repo().claimNotice(accA.id, id, at(15), "whatsapp_manual", NOW),
    ).toBe(true);

    await repo().releasePush(id, at(13));
    expect(await rowOf(id)).toMatchObject({
      endpoint: null,
      p256dh: null,
      auth: null,
    });
    expect(await repo().listNotices(accA.id, [id])).toEqual([
      { entryId: id, startsAt: at(15) },
    ]);
  });

  it("refuses a notice that carries another account than its entry's", async () => {
    const { accB, entry } = await seed();
    const e = await repo().upsertEntry(entry());

    const error = await testDb()
      .insert(WaitlistNotice)
      .values({
        accountId: accB.id,
        entryId: e?.id ?? "",
        startsAt: at(13),
        channel: "push",
      })
      .catch((err: unknown) => err);
    expect(pgErrorCode(error)).toBe("23503");
  });

  it("lists the cancelled slots after `from` that are still free", async () => {
    const { accA, accB, proA, proB } = await seed();
    const appt = (h: number, over = {}) =>
      seedBooking(accA.id, proA.id, {
        startsAt: at(h),
        endsAt: new Date(at(h).getTime() + 1_800_000),
        status: "cancelled",
        ...over,
      });
    await appt(13); // free again: offered
    await appt(14); // taken again by someone else: not offered
    await seedBooking(accA.id, proA.id, {
      startsAt: new Date(at(14).getTime() + 900_000),
      endsAt: new Date(at(14).getTime() + 2_700_000),
    });
    await appt(9); // before `from`
    await appt(16, { kind: "block" }); // a block is not a client's slot
    await seedBooking(accB.id, proB.id, {
      startsAt: at(17),
      endsAt: new Date(at(17).getTime() + 1_800_000),
      status: "cancelled",
    });

    expect(await repo().listFreedSlots(accA.id, proA.id, at(10), NOW)).toEqual([
      { startsAt: at(13) },
    ]);
  });

  it("sees a freed slot as taken only while a live booking covers its start", async () => {
    const { accA, accB, proA, proB } = await seed();
    const start = at(13);
    const covering = (over = {}) => ({
      startsAt: new Date(start.getTime() - 900_000),
      endsAt: new Date(start.getTime() + 900_000),
      ...over,
    });
    const taken = () => repo().isSlotTaken(accA.id, proA.id, start, NOW);

    await seedBooking(accA.id, proA.id, covering({ status: "cancelled" }));
    await seedBooking(accB.id, proB.id, covering());
    const hold = await seedBooking(
      accA.id,
      proA.id,
      covering({ status: "pending_deposit", holdExpiresAt: NOW }),
    );
    // Cancelled, another account's, and an elapsed hold leave it free.
    expect(await taken()).toBe(false);

    await testDb()
      .update(Booking)
      .set({ holdExpiresAt: new Date(NOW.getTime() + 600_000) })
      .where(eq(Booking.id, hold.id));
    expect(await taken()).toBe(true);
  });

  it("expires the open entries that are due, and only those", async () => {
    const { entry } = await seed();
    const due = await repo().upsertEntry(entry({ expiresAt: NOW }));
    const live = await repo().upsertEntry(entry({ clientPhone: "2" }));

    expect(await repo().expireDue(NOW)).toBe(1);
    expect((await rowOf(due?.id ?? ""))?.status).toBe("expired");
    expect((await rowOf(live?.id ?? ""))?.status).toBe("active");
  });
});
