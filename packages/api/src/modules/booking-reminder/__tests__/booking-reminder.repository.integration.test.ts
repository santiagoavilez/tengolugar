import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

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
import { createBookingReminderService } from "../booking-reminder.service";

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

  it("keeps one device per booking: a new one replaces it", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    await repo().upsert(acc.id, b.id, DEVICE);

    await repo().upsert(acc.id, b.id, {
      ...DEVICE,
      endpoint: "https://fcm.googleapis.com/fcm/send/2",
    });

    const rows = await testDb().select().from(BookingReminder);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      endpoint: "https://fcm.googleapis.com/fcm/send/2",
    });
    expect(await repo().hasReminder(b.id)).toBe(true);
  });

  it("lists only devices of active, not yet reminded bookings inside the window", async () => {
    const { acc, book } = await seed();
    const ok = await book("tok-ok", 13);
    const cancelled = await book("tok-cancelled", 15, { status: "cancelled" });
    const sent = await book("tok-sent", 17);
    // The barber already reminded this one by WhatsApp.
    const manual = await book("tok-manual", 19, {
      reminderSentAt: FROM,
      reminderChannel: "whatsapp_manual",
    });
    const outside = await seedBooking(acc.id, ok.professionalId, {
      startsAt: TO,
      endsAt: new Date(TO.getTime() + 3600_000),
      accessToken: "tok-outside",
    });
    for (const b of [ok, cancelled, sent, manual, outside])
      await repo().upsert(acc.id, b.id, DEVICE);
    const [sentDevice] = await testDb()
      .select({ id: BookingReminder.id })
      .from(BookingReminder)
      .where(eq(BookingReminder.bookingId, sent.id));
    await repo().claim(sent.id, sentDevice?.id ?? "", FROM);

    const rows = await repo().listUnsent(FROM, TO);

    expect(rows).toEqual([
      expect.objectContaining({
        ...DEVICE,
        bookingId: ok.id,
        accessToken: "tok-ok",
        startsAt: ok.startsAt,
        timezone: "America/Argentina/Buenos_Aires",
        professionalName: expect.any(String),
        serviceName: null,
      }),
    ]);
  });

  it("lets only one of two concurrent runs claim a booking, as push", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    await repo().upsert(acc.id, b.id, DEVICE);
    const [device] = await repo().listUnsent(FROM, TO);
    const reminderId = device?.id ?? "";

    const claims = await Promise.all([
      repo().claim(b.id, reminderId, FROM),
      repo().claim(b.id, reminderId, FROM),
    ]);

    expect(claims.sort()).toEqual([false, true]);
    expect(await repo().listUnsent(FROM, TO)).toEqual([]);
    const [row] = await testDb()
      .select({ at: Booking.reminderSentAt, channel: Booking.reminderChannel })
      .from(Booking)
      .where(eq(Booking.id, b.id));
    expect(row).toEqual({ at: FROM, channel: "push" });
  });

  it("never claims a booking the barber already reminded by WhatsApp", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13, {
      reminderSentAt: FROM,
      reminderChannel: "whatsapp_manual",
    });
    await repo().upsert(acc.id, b.id, DEVICE);
    const [device] = await testDb().select().from(BookingReminder);

    expect(await repo().claim(b.id, device?.id ?? "", TO)).toBe(false);
    const [row] = await testDb()
      .select({ channel: Booking.reminderChannel })
      .from(Booking)
      .where(eq(Booking.id, b.id));
    expect(row?.channel).toBe("whatsapp_manual");
  });

  it("release undoes a push claim and deletes the device, so the barber sees it", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    await repo().upsert(acc.id, b.id, DEVICE);
    const [device] = await repo().listUnsent(FROM, TO);
    await repo().claim(b.id, device?.id ?? "", FROM);

    await repo().release(b.id, device?.id ?? "");

    const [row] = await testDb()
      .select({ at: Booking.reminderSentAt, channel: Booking.reminderChannel })
      .from(Booking)
      .where(eq(Booking.id, b.id));
    expect(row).toEqual({ at: null, channel: null });
    expect(await repo().hasReminder(b.id)).toBe(false);
  });

  it("never claims a booking cancelled after the list was read, nor a device a reschedule moved to the new booking", async () => {
    const { acc, book } = await seed();
    const old = await book("tok-old", 13);
    await repo().upsert(acc.id, old.id, DEVICE);
    const [device] = await repo().listUnsent(FROM, TO);
    const reminderId = device?.id ?? "";
    // The reschedule: old row cancelled, its device moved to the new one.
    const moved = await book("tok-new", 15);
    await testDb()
      .update(Booking)
      .set({ status: "cancelled" })
      .where(eq(Booking.id, old.id));

    expect(await repo().claim(old.id, reminderId, FROM)).toBe(false);
    await testDb()
      .update(BookingReminder)
      .set({ bookingId: moved.id })
      .where(eq(BookingReminder.id, reminderId));
    // Even back to active, the device is no longer the old booking's.
    await testDb()
      .update(Booking)
      .set({ status: "confirmed" })
      .where(eq(Booking.id, old.id));
    expect(await repo().claim(old.id, reminderId, FROM)).toBe(false);
    expect(await repo().claim(moved.id, reminderId, FROM)).toBe(true);
  });

  it("never re-claims a booking whose failed push already released it (overlapping runs)", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    await repo().upsert(acc.id, b.id, DEVICE);
    // Both runs listed the device before either claimed.
    const [device] = await repo().listUnsent(FROM, TO);
    const reminderId = device?.id ?? "";
    expect(await repo().claim(b.id, reminderId, FROM)).toBe(true);
    await repo().release(b.id, reminderId);

    // The second run's stale row must not push to the dropped device.
    expect(await repo().claim(b.id, reminderId, FROM)).toBe(false);
  });

  it("sends each push once when the cron runs twice in a row", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13); // 2026-03-11 10:00 Buenos Aires
    await repo().upsert(acc.id, b.id, DEVICE);
    const send = vi.fn().mockResolvedValue({ ok: true });
    const service = createBookingReminderService({
      repository: repo(),
      sender: { send },
      publicKey: "BPublic",
      now: () => new Date("2026-03-10T13:00:00Z"), // the day before, 10:00
    });

    const runs = await Promise.all([service.sendDue(), service.sendDue()]);
    const again = await service.sendDue();

    expect(send).toHaveBeenCalledTimes(1);
    expect(runs.map((r) => r.sent).sort()).toEqual([0, 1]);
    expect(again).toEqual({ sent: 0, dropped: 0, failed: 0, unconfirmed: 0 });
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
