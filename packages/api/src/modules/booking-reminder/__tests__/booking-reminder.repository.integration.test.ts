import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Booking, BookingReminder, eq } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createBookingReminderRepository } from "../booking-reminder.repository";

const repo = () =>
  createBookingReminderRepository(
    testDb() as unknown as Parameters<
      typeof createBookingReminderRepository
    >[0],
  );
const DEVICE = {
  endpoint: "https://fcm.googleapis.com/fcm/send/1",
  p256dh: "key-1",
  auth: "auth-1",
};
// The repository takes explicit instants (never the clock), so fixed dates are safe.
const FROM = new Date("2026-03-10T23:00:00Z");
const TO = new Date("2026-03-12T23:00:00Z");
const hour = (h: number) => new Date(Date.UTC(2026, 2, 11, h));

const seed = async () => {
  const acc = await seedAccount("a");
  const pro = await seedProfessional(acc.id, "pro-a");
  const book = (token: string, h: number, over = {}) =>
    seedBooking(acc.id, pro.id, {
      startsAt: hour(h),
      endsAt: hour(h + 1),
      accessToken: token,
      ...over,
    });
  return { acc, pro, book };
};

describe("booking reminder repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("finds an appointment by token, never a block", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    await book("tok-block", 15, { kind: "block" });

    expect(await repo().findBookingByToken("tok-1")).toEqual({
      id: b.id,
      accountId: acc.id,
      status: "confirmed",
      startsAt: b.startsAt,
    });
    expect(await repo().findBookingByToken("tok-block")).toBeNull();
    expect(await repo().findBookingByToken("nope")).toBeNull();
  });

  it("keeps one device per booking: a new one replaces it and keeps sentAt", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    await repo().upsert(acc.id, b.id, DEVICE);
    const [first] = await repo().listUnsent(FROM, TO);
    await repo().claim(first?.id ?? "", FROM);

    await repo().upsert(acc.id, b.id, {
      ...DEVICE,
      endpoint: "https://fcm.googleapis.com/fcm/send/2",
    });

    const rows = await testDb().select().from(BookingReminder);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      endpoint: "https://fcm.googleapis.com/fcm/send/2",
      sentAt: FROM,
    });
    expect(await repo().hasReminder(b.id)).toBe(true);
  });

  it("lists only unsent reminders of active bookings inside the window", async () => {
    const { acc, book } = await seed();
    const ok = await book("tok-ok", 13);
    const cancelled = await book("tok-cancelled", 15, { status: "cancelled" });
    const sent = await book("tok-sent", 17);
    const outside = await seedBooking(acc.id, ok.professionalId, {
      startsAt: TO,
      endsAt: new Date(TO.getTime() + 3600_000),
      accessToken: "tok-outside",
    });
    for (const b of [ok, cancelled, sent, outside])
      await repo().upsert(acc.id, b.id, DEVICE);
    const sentRow = (await repo().listUnsent(FROM, TO)).find(
      (r) => r.accessToken === "tok-sent",
    );
    await repo().claim(sentRow?.id ?? "", FROM);

    const rows = await repo().listUnsent(FROM, TO);

    expect(rows).toEqual([
      expect.objectContaining({
        ...DEVICE,
        accessToken: "tok-ok",
        startsAt: ok.startsAt,
        timezone: "America/Argentina/Buenos_Aires",
        professionalName: expect.any(String),
        serviceName: null,
      }),
    ]);
  });

  it("lets only one of two concurrent runs claim a reminder", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    await repo().upsert(acc.id, b.id, DEVICE);
    const [row] = await repo().listUnsent(FROM, TO);
    const id = row?.id ?? "";

    const claims = await Promise.all([
      repo().claim(id, FROM),
      repo().claim(id, FROM),
    ]);

    expect(claims.sort()).toEqual([false, true]);
    expect(await repo().listUnsent(FROM, TO)).toEqual([]);
  });

  it("removes, drops, and cascades with the booking", async () => {
    const { acc, book } = await seed();
    const a = await book("tok-a", 13);
    const b = await book("tok-b", 15);
    const c = await book("tok-c", 17);
    for (const x of [a, b, c]) await repo().upsert(acc.id, x.id, DEVICE);

    await repo().remove(a.id);
    const [row] = await testDb()
      .select({ id: BookingReminder.id })
      .from(BookingReminder)
      .where(eq(BookingReminder.bookingId, b.id));
    await repo().drop(row?.id ?? "");
    await testDb().delete(Booking).where(eq(Booking.id, c.id));

    expect(await testDb().select().from(BookingReminder)).toEqual([]);
    expect(await repo().hasReminder(a.id)).toBe(false);
  });
});
