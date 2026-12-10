import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Booking, eq } from "@acme/db";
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
// Booked three days before the window.
const EARLY = new Date("2026-03-07T12:00:00Z");
const hour = (h: number) => new Date(Date.UTC(2026, 2, 11, h));
const client = {
  clientName: "Ana",
  clientPhone: "5492984123456",
  createdAt: EARLY,
};

const seed = async () => {
  const acc = await seedAccount("a");
  const pro = await seedProfessional(acc.id, "pro-a");
  const book = (token: string | null, h: number, over = {}) =>
    seedBooking(acc.id, pro.id, {
      startsAt: hour(h),
      endsAt: hour(h + 1),
      accessToken: token,
      ...client,
      ...over,
    });
  return { acc, pro, book };
};

const channelOf = async (id: string) => {
  const [row] = await testDb()
    .select({ channel: Booking.reminderChannel })
    .from(Booking)
    .where(eq(Booking.id, id));
  return row?.channel;
};

describe("booking reminder repository: WhatsApp API (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("lists only active, unreminded bookings with a phone, a link and no push device, however late they were booked", async () => {
    const { acc, pro, book } = await seed();
    const ok = await book("tok-ok", 13);
    await book("tok-cancelled", 14, { status: "cancelled" });
    await book("tok-nophone", 15, { clientPhone: null });
    // The barber's manual appointment: no private link for the button.
    await book(null, 16);
    // Booked minutes before: still listed, every booking gets a reminder.
    const late = await book("tok-late", 17, { createdAt: FROM });
    await book("tok-reminded", 18, {
      reminderSentAt: FROM,
      reminderChannel: "whatsapp_manual",
    });
    const push = await book("tok-push", 19);
    await repo().upsert(acc.id, push.id, DEVICE);
    await book("tok-dead-hold", 20, {
      status: "pending_deposit",
      holdExpiresAt: new Date(FROM.getTime() - 1000),
    });
    await book("tok-block", 21, { kind: "block" });
    await book("tok-expired", 22, { status: "expired", holdExpiresAt: FROM });
    await seedBooking(acc.id, pro.id, {
      ...client,
      startsAt: TO,
      endsAt: new Date(TO.getTime() + 3600_000),
      accessToken: "tok-outside",
    });

    const rows = (await repo().listWhatsAppDue(FROM, TO)).sort(
      (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
    );

    expect(rows).toEqual([
      {
        accountId: acc.id,
        bookingId: ok.id,
        startsAt: ok.startsAt,
        accessToken: "tok-ok",
        clientName: "Ana",
        clientPhone: "5492984123456",
        timezone: "America/Argentina/Buenos_Aires",
        accessStatus: "trial",
        accessUntil: expect.any(Date),
        professionalName: expect.any(String),
        professionalClerkUserId: pro.clerkUserId,
        professionalWhatsapp: pro.whatsapp,
        serviceName: null,
        locationName: ok.locationName,
        locationAddress: ok.locationAddress,
      },
      expect.objectContaining({ bookingId: late.id, accessToken: "tok-late" }),
    ]);
  });

  it("claims once as whatsapp_api and never over a push device", async () => {
    const { acc, book } = await seed();
    const b = await book("tok-1", 13);
    const push = await book("tok-push", 15);
    await repo().upsert(acc.id, push.id, DEVICE);

    const claims = await Promise.all([
      repo().claimWhatsApp(b.id, FROM),
      repo().claimWhatsApp(b.id, FROM),
    ]);

    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await channelOf(b.id)).toBe("whatsapp_api");
    expect(await repo().claimWhatsApp(push.id, FROM)).toBe(false);
    expect(await channelOf(push.id)).toBeNull();
  });

  it("never claims a booking cancelled or rescheduled after the list was read", async () => {
    const { book } = await seed();
    const cancelled = await book("tok-1", 13);
    const deadHold = await book("tok-2", 15, {
      status: "pending_deposit",
      holdExpiresAt: new Date(FROM.getTime() - 1),
    });
    await testDb()
      .update(Booking)
      .set({ status: "cancelled" })
      .where(eq(Booking.id, cancelled.id));

    expect(await repo().claimWhatsApp(cancelled.id, FROM)).toBe(false);
    expect(await repo().claimWhatsApp(deadHold.id, FROM)).toBe(false);
    expect(await channelOf(cancelled.id)).toBeNull();
  });

  it("releases only its own claim, never the barber's manual reminder", async () => {
    const { book } = await seed();
    const mine = await book("tok-1", 13);
    const manual = await book("tok-2", 15, {
      reminderSentAt: FROM,
      reminderChannel: "whatsapp_manual",
    });
    await repo().claimWhatsApp(mine.id, FROM);

    await repo().releaseWhatsApp(mine.id);
    await repo().releaseWhatsApp(manual.id);

    expect(await channelOf(mine.id)).toBeNull();
    expect(await channelOf(manual.id)).toBe("whatsapp_manual");
  });
});
