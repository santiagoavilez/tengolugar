import { createHash, randomBytes } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";

import {
  Booking,
  BookingReminder,
  eq,
  PhoneVerificationProof,
  Professional,
  Service,
  WaitlistEntry,
  WeeklySchedule,
} from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

const transport = vi.hoisted(() => ({
  whatsappCode: vi.fn(() => Promise.resolve()),
  whatsappReminder: vi.fn(() => Promise.resolve()),
  push: vi.fn(() => Promise.resolve({ ok: false, gone: false })),
  upload: vi.fn(() => Promise.resolve()),
}));

vi.mock("@acme/db/client", async () => ({
  db: (await import("@acme/db/testing")).testDb(),
}));
vi.mock("../../../lib/whatsapp-code-sender", () => ({
  whatsAppCodeSender: () => ({ sendCode: transport.whatsappCode }),
}));
vi.mock("../../../lib/whatsapp-reminder-sender", () => ({
  WHATSAPP_REMINDER_TEMPLATE: "booking_reminder_v2",
  whatsAppReminderSender: () => ({ send: transport.whatsappReminder }),
}));
vi.mock("../../../lib/web-push-sender", () => ({
  createWebPushSender: () => ({ send: transport.push }),
}));
vi.mock("../../../lib/cloudinary-deposit-proofs", () => ({
  cloudinaryDepositProofs: { folder: "test", upload: transport.upload },
}));

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await closeTestDb();
});

it("runs deposit events with WhatsApp enabled without sending a Cloud API message", async () => {
  await setupTestDb();
  await truncateAll();
  vi.stubEnv("WHATSAPP_BOOKING_CODE", "true");
  vi.stubEnv("VAPID_PUBLIC_KEY", "test");
  vi.stubEnv("VAPID_PRIVATE_KEY", "test");
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.test");
  const db = testDb();
  // Receipt writes use Postgres time, so simulated appointments must still
  // be in the real future. Keep 09:00 Buenos Aires for the schedule fixture.
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + 1);
  now.setUTCHours(12, 0, 0, 0);
  // Load the code before faking Date: a TZDate class built on the fake Date
  // converts zones wrong when the process runs in UTC (as CI does).
  const { createCallerFactory, createTRPCRouter } =
    await import("../../../trpc");
  const { createPublicBookingRouter, uploadDepositProof } =
    await import("../../public-booking/public-booking.router");
  const { createDepositRouter } = await import("../deposit.router");
  const { createBookingRouter } = await import("../../booking/booking.router");
  const { runDepositHoldJob, sendDueReminders } =
    await import("../../booking-reminder/booking-reminder.router");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
  const account = await seedAccount("deposit-channels");
  const professional = await seedProfessional(account.id, "deposit-channels");
  await db
    .update(Professional)
    .set({
      clerkUserId: account.ownerClerkUserId,
      depositMode: "transfer",
      depositAmount: 2000,
      transferAlias: "deposits.test",
      whatsapp: "5492984123456",
      minLeadMinutes: 0,
    })
    .where(eq(Professional.id, professional.id));
  const owner = { accountId: account.id, professionalId: professional.id };
  const [service] = await db
    .insert(Service)
    .values({
      ...owner,
      name: "Corte",
      durationMin: 30,
      price: 5000,
    })
    .returning();
  if (!service) throw new Error("missing service fixture");
  await db.insert(WeeklySchedule).values({
    ...owner,
    dayOfWeek: now.getUTCDay(),
    startMinute: 540,
    endMinute: 1080,
  });
  const clientPhone = "5492984111222";
  const proofToken = randomBytes(32).toString("base64url");
  await db.insert(PhoneVerificationProof).values({
    accountId: account.id,
    phone: clientPhone,
    expiresAt: at(180),
    tokenHash: createHash("sha256").update(proofToken).digest("hex"),
  });

  const caller = createCallerFactory(
    createTRPCRouter({
      publicBooking: createPublicBookingRouter(),
      deposit: createDepositRouter(),
      booking: createBookingRouter(),
    }),
  );
  const visitor = caller({
    auth: { userId: null },
    db,
    ip: null,
  } as unknown as Parameters<typeof caller>[0]);
  const panel = caller({
    auth: { userId: account.ownerClerkUserId },
    db,
    ip: null,
  } as unknown as Parameters<typeof caller>[0]);
  await db.insert(WaitlistEntry).values({
    ...owner,
    preferredBand: "any",
    clientName: "Ana",
    clientPhone,
    expiresAt: at(360),
  });
  const waitlistStatus = async () =>
    (
      await db.query.WaitlistEntry.findFirst({
        where: eq(WaitlistEntry.accountId, account.id),
      })
    )?.status;
  const reopenWaitlist = () =>
    db
      .update(WaitlistEntry)
      .set({ status: "active" })
      .where(eq(WaitlistEntry.accountId, account.id));
  const created = await visitor.publicBooking.create({
    slug: professional.slug,
    serviceId: service.id,
    startsAt: at(120),
    clientName: "Ana",
    clientPhone,
    proofToken,
  });
  expect(created.deposit).toBeTruthy();
  expect(await waitlistStatus()).toBe("active");
  const [hold] = await db
    .select()
    .from(Booking)
    .where(eq(Booking.accessToken, created.accessToken));
  if (!hold) throw new Error("missing deposit hold");
  const device = {
    endpoint: "https://fcm.googleapis.com/fcm/send/test",
    p256dh: "test",
    auth: "test",
  };
  await db
    .insert(BookingReminder)
    .values({ accountId: account.id, bookingId: hold.id, ...device });
  vi.setSystemTime(at(20));
  expect(await runDepositHoldJob()).toMatchObject({ failed: 1, expired: 0 });
  vi.setSystemTime(at(30));
  expect(await runDepositHoldJob()).toMatchObject({ failed: 1, expired: 1 });
  expect(await waitlistStatus()).toBe("active");
  expect(transport.push).toHaveBeenCalledTimes(2);

  const receipt = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])]);
  expect(await uploadDepositProof(created.accessToken, receipt)).toMatchObject({
    outcome: "reactivated",
  });
  expect(await waitlistStatus()).toBe("active");
  const resolutionInput = async (bookingId: string) => {
    const card = (await panel.deposit.pendingDeposits()).find(
      (entry) => entry.bookingId === bookingId,
    );
    if (!card) throw new Error("missing pending receipt");
    return { bookingId, receiptRevision: card.receiptRevision };
  };
  await panel.deposit.approveDeposit(await resolutionInput(hold.id));
  expect(await waitlistStatus()).toBe("booked");
  const seedPending = (start: number) =>
    seedBooking(account.id, professional.id, {
      serviceId: service.id,
      startsAt: at(start),
      endsAt: at(start + 30),
      status: "pending_deposit",
      holdExpiresAt: at(60),
      accessToken: randomBytes(32).toString("base64url"),
      depositAmount: 2000,
      clientName: "Ana",
      clientPhone,
    });
  const onTime = async (start: number) => {
    const pending = await seedPending(start);
    if (!pending.accessToken) throw new Error("missing deposit token");
    expect(await uploadDepositProof(pending.accessToken, receipt)).toEqual({
      ok: true,
    });
    return pending.id;
  };
  await reopenWaitlist();
  await panel.deposit.payAtVenue(await resolutionInput(await onTime(180)));
  expect(await waitlistStatus()).toBe("booked");
  await reopenWaitlist();
  await panel.deposit.rejectDeposit({
    ...(await resolutionInput(await onTime(240))),
    reason: "not_received",
  });
  expect(await waitlistStatus()).toBe("active");
  const noShow = await onTime(300);
  vi.setSystemTime(at(301));
  expect(
    await panel.booking.markAttendance({ id: noShow, status: "no_show" }),
  ).toMatchObject({ status: "no_show" });
  expect(transport.upload).toHaveBeenCalledTimes(4);
  // A due hold with no push subscription still expires, silently.
  const pushesBefore = transport.push.mock.calls.length;
  const unsubscribed = await seedBooking(account.id, professional.id, {
    serviceId: service.id,
    startsAt: at(600),
    endsAt: at(630),
    createdAt: at(240),
    status: "pending_deposit",
    holdExpiresAt: at(290),
    accessToken: randomBytes(32).toString("base64url"),
    depositAmount: 2000,
    clientName: "Ana",
    clientPhone,
  });
  expect(await runDepositHoldJob()).toMatchObject({ expired: 1 });
  expect(
    (
      await db.query.Booking.findFirst({
        where: eq(Booking.id, unsubscribed.id),
      })
    )?.status,
  ).toBe("expired");
  expect(transport.push).toHaveBeenCalledTimes(pushesBefore);
  expect(transport.whatsappCode).not.toHaveBeenCalled();
  expect(transport.whatsappReminder).not.toHaveBeenCalled();

  // Positive controls: the wired senders still run for non-deposit events.
  await visitor.publicBooking.requestCode({
    slug: professional.slug,
    clientPhone: "5492984222333",
  });
  expect(transport.whatsappCode).toHaveBeenCalledOnce();
  // The WhatsApp reminder needs a phone proven when the booking was made.
  await db.insert(PhoneVerificationProof).values({
    accountId: account.id,
    phone: clientPhone,
    createdAt: at(-2900),
    expiresAt: at(180),
    tokenHash: "earlier-proof",
  });
  await seedBooking(account.id, professional.id, {
    serviceId: service.id,
    startsAt: at(1740),
    endsAt: at(1770),
    createdAt: at(-2880),
    clientName: "Ana",
    clientPhone,
    accessToken: randomBytes(32).toString("base64url"),
  });
  expect(await sendDueReminders()).toMatchObject({ whatsappSent: 1 });
  expect(transport.whatsappReminder).toHaveBeenCalledOnce();
});
