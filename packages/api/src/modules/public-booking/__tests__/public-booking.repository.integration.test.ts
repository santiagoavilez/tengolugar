import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  Account,
  Booking,
  BookingReminder,
  Notification,
  Professional,
  ScheduleConflictError,
  ScheduleException,
  Service,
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

import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { createBookingRepository } from "../../booking/booking.repository";
import { createBookingService } from "../../booking/booking.service";
import { createNotificationRepository } from "../../notification/notification.repository";
import { createNotificationService } from "../../notification/notification.service";
import { createScheduleRepository } from "../../schedule/schedule.repository";
import { createPublicBookingRepository } from "../public-booking.repository";
import { createPublicBookingService } from "../public-booking.service";

// Thursday 09:00 Buenos Aires. Monday 2026-11-09 is open 09:00-13:00 local (12:00Z-16:00Z).
const NOW = new Date("2026-11-05T12:00:00Z");
const at = (hhmm: string, day = "09") =>
  new Date(`2026-11-${day}T${hhmm}:00.000Z`);
const bookingDb = () =>
  testDb() as unknown as Parameters<typeof createPublicBookingRepository>[0];

const service = (
  over: Partial<Parameters<typeof createPublicBookingService>[0]> = {},
) =>
  createPublicBookingService({
    phoneVerification: verifiedPhonePort(),
    repository: createPublicBookingRepository(bookingDb(), () => NOW),
    now: () => NOW,
    ...over,
  });

/** One barber with one 30 min service and Monday open 09:00-13:00 local. */
const seedBarber = async (key: string) => {
  const account = await seedAccount(key);
  const professional = await seedProfessional(account.id, key);
  const [svc] = await testDb()
    .insert(Service)
    .values({
      accountId: account.id,
      professionalId: professional.id,
      name: "Corte",
      durationMin: 30,
      price: 8000,
    })
    .returning();
  if (!svc) throw new Error("seed service failed");
  await testDb().insert(WeeklySchedule).values({
    accountId: account.id,
    professionalId: professional.id,
    dayOfWeek: 1,
    startMinute: 540,
    endMinute: 780,
  });
  return { account, professional, svc };
};

const book = (
  slug: string,
  serviceId: string,
  startsAt: Date,
  phone = "5492984111222",
) =>
  service().create({
    slug,
    serviceId,
    startsAt,
    clientName: "Juan",
    clientPhone: phone,
  });

const starts = async (slug: string, serviceId: string, date = "2026-11-09") =>
  (await service().slots(slug, serviceId, date)).slots.map((s) =>
    s.startsAt.toISOString().slice(11, 16),
  );

type SeedOver = Partial<typeof Booking.$inferInsert> & {
  startsAt: Date;
  endsAt: Date;
};

describe("public booking (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("allows exactly one active booking when late revival races a new public booking", async () => {
    const { account, professional, svc } = await seedBarber("race");
    const late = await seedBooking(account.id, professional.id, {
      startsAt: at("13:00"),
      endsAt: at("13:30"),
      status: "pending_deposit",
      holdExpiresAt: NOW,
      depositAmount: 5000,
      accessToken: "late-race-token",
      serviceId: svc.id,
    });
    const client = service({
      depositProofs: {
        folder: "test",
        upload: () => Promise.resolve(),
        destroy: () => Promise.resolve(),
      },
    });
    const receipt = new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)]);
    const [proof, replacement] = await Promise.allSettled([
      client.uploadDepositProof("late-race-token", receipt),
      book("race", svc.id, late.startsAt),
    ]);
    const rows = await testDb().select().from(Booking);
    expect(
      rows.filter(
        (row) => row.status === "confirmed" || row.status === "pending_deposit",
      ),
    ).toHaveLength(1);
    expect(proof).toMatchObject({ status: "fulfilled" });
    expect(rows.find((row) => row.id === late.id)).toMatchObject({
      status:
        replacement.status === "fulfilled" ? "expired" : "pending_deposit",
      lateProof: true,
      depositProofPublicId: expect.any(String),
    });
    expect(await client.get("late-race-token")).toMatchObject({
      lateDeposit: replacement.status === "fulfilled" ? "taken" : "reactivated",
    });
  });

  it("keeps a late receipt on the expired row when the overlap constraint rejects revival", async () => {
    const { account, professional, svc } = await seedBarber("taken");
    const late = await seedBooking(account.id, professional.id, {
      startsAt: at("13:00"),
      endsAt: at("13:30"),
      status: "expired",
      holdExpiresAt: NOW,
      depositAmount: 5000,
      accessToken: "late-taken-token",
      serviceId: svc.id,
    });
    await book("taken", svc.id, late.startsAt);
    const client = service({
      depositProofs: {
        folder: "test",
        upload: () => Promise.resolve(),
        destroy: () => Promise.resolve(),
      },
    });
    await expect(
      client.uploadDepositProof(
        "late-taken-token",
        new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)]),
      ),
    ).resolves.toEqual({ ok: true, outcome: "taken" });
    const row = await testDb().query.Booking.findFirst({
      where: eq(Booking.id, late.id),
    });
    expect(row).toMatchObject({
      status: "expired",
      lateProof: true,
      depositProofPublicId: expect.any(String),
    });
  });

  it("shows the client the alias stored on the booking, not the professional's current one", async () => {
    const { account, professional, svc } = await seedBarber("stored-alias");
    await testDb()
      .update(Professional)
      .set({ transferAlias: "alias.nuevo" })
      .where(eq(Professional.id, professional.id));
    await seedBooking(account.id, professional.id, {
      startsAt: at("14:00"),
      endsAt: at("14:30"),
      status: "pending_deposit",
      holdExpiresAt: new Date(NOW.getTime() + 600_000),
      depositAmount: 5000,
      depositAlias: "alias.viejo",
      accessToken: "stored-alias-token",
      serviceId: svc.id,
    });

    expect((await service().get("stored-alias-token")).deposit).toMatchObject({
      amount: 5000,
      alias: "alias.viejo",
    });
  });

  it("falls back to the professional's current alias for a booking stored without one", async () => {
    const { account, professional, svc } = await seedBarber("no-alias");
    await testDb()
      .update(Professional)
      .set({ transferAlias: " alias.actual " })
      .where(eq(Professional.id, professional.id));
    await seedBooking(account.id, professional.id, {
      startsAt: at("14:00"),
      endsAt: at("14:30"),
      status: "pending_deposit",
      holdExpiresAt: new Date(NOW.getTime() + 600_000),
      depositAmount: 5000,
      accessToken: "no-alias-token",
      serviceId: svc.id,
    });

    expect((await service().get("no-alias-token")).deposit).toMatchObject({
      amount: 5000,
      alias: "alias.actual",
    });
  });

  it("records a late proof for follow-up at the phone cap without claiming the slot was taken", async () => {
    const { account, professional, svc } = await seedBarber("late-phone-cap");
    await book(professional.slug, svc.id, at("12:00"));
    await book(professional.slug, svc.id, at("12:30"));
    const late = await seedBooking(account.id, professional.id, {
      startsAt: at("14:00"),
      endsAt: at("14:30"),
      status: "expired",
      holdExpiresAt: NOW,
      depositAmount: 5000,
      accessToken: "late-phone-cap-token",
      clientPhone: "5492984111222",
      serviceId: svc.id,
    });
    const client = service({
      depositProofs: {
        folder: "test",
        upload: () => Promise.resolve(),
        destroy: () => Promise.resolve(),
      },
    });
    await expect(
      client.uploadDepositProof(
        "late-phone-cap-token",
        new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)]),
      ),
    ).resolves.toEqual({ ok: true, outcome: "follow_up" });
    expect(await client.get("late-phone-cap-token")).toMatchObject({
      status: "expired",
      lateDeposit: "follow_up",
      hasDepositProof: true,
    });
    const row = await testDb().query.Booking.findFirst({
      where: eq(Booking.id, late.id),
    });
    expect(row).toMatchObject({
      status: "expired",
      lateProof: true,
      lateResolvedAt: null,
    });
    expect(await starts(professional.slug, svc.id)).toContain("14:00");
  });

  it("rolls back overlap cleanup if a different overlapping booking prevents revival", async () => {
    const { account, professional, svc } = await seedBarber("late-savepoint");
    const late = await seedBooking(account.id, professional.id, {
      startsAt: at("13:00"),
      endsAt: at("14:00"),
      status: "expired",
      holdExpiresAt: NOW,
      depositAmount: 5000,
      accessToken: "late-savepoint-token",
      serviceId: svc.id,
    });
    const elapsed = await seedBooking(account.id, professional.id, {
      startsAt: at("13:00"),
      endsAt: at("13:30"),
      status: "pending_deposit",
      holdExpiresAt: NOW,
    });
    await book(professional.slug, svc.id, at("13:30"));

    const repository = createPublicBookingRepository(bookingDb(), () => NOW);
    await expect(
      repository.recordLateDepositProof(
        {
          accountId: account.id,
          professionalId: professional.id,
          id: late.id,
          token: "late-savepoint-token",
        },
        "kept-receipt",
        2,
      ),
    ).resolves.toMatchObject({ outcome: "taken" });
    const rows = await testDb()
      .select()
      .from(Booking)
      .where(
        and(
          eq(Booking.accountId, account.id),
          eq(Booking.professionalId, professional.id),
        ),
      );
    expect(rows.find(({ id }) => id === elapsed.id)).toMatchObject({
      status: "pending_deposit",
      holdExpiresAt: NOW,
      updatedAt: elapsed.updatedAt,
    });
    expect(rows.find(({ id }) => id === late.id)).toMatchObject({
      status: "expired",
      depositProofPublicId: "kept-receipt",
    });
  });

  it.each(["deadline", "start"] as const)(
    "does not revive or confirm using time from before a lock that crosses the %s",
    async (boundary) => {
      const { account, professional } = await seedBarber(`lock-${boundary}`);
      const repository = createPublicBookingRepository(bookingDb());
      const sampledAt = new Date();
      const cutoff = new Date(sampledAt.getTime() + 1_000);
      const startsAt =
        boundary === "start" ? cutoff : new Date(cutoff.getTime() + 3_600_000);
      const token = `proof-lock-${boundary}`;
      const row = await seedBooking(account.id, professional.id, {
        startsAt,
        endsAt: new Date(startsAt.getTime() + 1_800_000),
        status: boundary === "start" ? "expired" : "pending_deposit",
        holdExpiresAt: boundary === "start" ? sampledAt : cutoff,
        accessToken: token,
      });
      const scope = {
        accountId: account.id,
        professionalId: professional.id,
        id: row.id,
        token,
      };
      const ownsRow = and(
        eq(Booking.accountId, scope.accountId),
        eq(Booking.professionalId, scope.professionalId),
        eq(Booking.id, scope.id),
      );
      let writing: Promise<unknown> | undefined;
      await testDb().transaction(async (tx) => {
        await tx
          .select({ id: Booking.id })
          .from(Booking)
          .where(ownsRow)
          .for("update");
        writing =
          boundary === "start"
            ? repository.recordLateDepositProof(scope, "too-late", 2)
            : repository.recordDepositProof(scope, "too-late");
        await tx.execute(sql`select pg_sleep(1.1)`);
      });
      const written = await writing;
      const stored = await testDb().query.Booking.findFirst({ where: ownsRow });
      if (boundary === "deadline") {
        expect(written).toBeNull();
        expect(stored?.depositProofPublicId).toBeNull();
        return;
      }
      // The client paid and started uploading before the start: the receipt is
      // kept for the professional's follow-up, and the booking stays expired.
      expect(written).toEqual({
        previousPublicId: null,
        outcome: "started",
      });
      expect(stored).toMatchObject({
        status: "expired",
        holdExpiresAt: null,
        lateProof: true,
        depositProofPublicId: "too-late",
      });
      // On reload the client sees the same "not reactivated" outcome.
      expect(await service().get(token)).toMatchObject({
        status: "expired",
        lateDeposit: "follow_up",
        hasDepositProof: true,
      });
    },
  );

  it("records proof against only a live scoped booking and returns the previous asset", async () => {
    const a = await seedBarber("receipt-a");
    const b = await seedBarber("receipt-b");
    const row = await seedBooking(a.account.id, a.professional.id, {
      startsAt: at("12:00"),
      endsAt: at("12:30"),
      status: "pending_deposit",
      depositAmount: 5000,
      holdExpiresAt: new Date(NOW.getTime() + 60_000),
      accessToken: "receipt-private-token",
    });
    let proofAt = NOW;
    const repository = createPublicBookingRepository(
      bookingDb(),
      () => proofAt,
    );
    const scope = {
      accountId: a.account.id,
      professionalId: a.professional.id,
      id: row.id,
      token: "receipt-private-token",
    };
    const publicId = `test/deposit-proofs/${a.account.id}/${row.id}/first`;
    const nextId = `test/deposit-proofs/${a.account.id}/${row.id}/second`;
    const thirdId = `test/deposit-proofs/${a.account.id}/${row.id}/third`;
    const save = (bookingScope: typeof scope, uploadedAt: Date) => {
      proofAt = uploadedAt;
      return repository.recordDepositProof(bookingScope, publicId);
    };
    const read = () =>
      testDb().query.Booking.findFirst({ where: eq(Booking.id, row.id) });

    expect(await save({ ...scope, accountId: b.account.id }, NOW)).toBeNull();
    expect(
      await save({ ...scope, professionalId: b.professional.id }, NOW),
    ).toBeNull();
    expect(await save({ ...scope, token: "other-token" }, NOW)).toBeNull();
    expect(await save(scope, new Date(NOW.getTime() + 60_000))).toBeNull();
    expect(await read()).toMatchObject({
      depositProofPublicId: null,
      depositProofUploadedAt: null,
    });

    expect(await save(scope, NOW)).toEqual({ previousPublicId: null });
    expect(await read()).toMatchObject({
      status: "pending_deposit",
      holdExpiresAt: null,
      depositProofPublicId: publicId,
      depositProofUploadedAt: NOW,
    });
    // Before the 12:00 start: a receipt after the start is refused (S8.12).
    const replacementAt = new Date(NOW.getTime() + 30_000);
    proofAt = replacementAt;
    const previousAssets = await Promise.all([
      repository.recordDepositProof(scope, nextId),
      repository.recordDepositProof(scope, thirdId),
    ]);
    const final = await read();
    expect([nextId, thirdId]).toContain(final?.depositProofPublicId);
    expect(previousAssets).toEqual(
      expect.arrayContaining([
        { previousPublicId: publicId },
        {
          previousPublicId:
            final?.depositProofPublicId === nextId ? thirdId : nextId,
        },
      ]),
    );
    await testDb()
      .update(Booking)
      .set({ status: "confirmed" })
      .where(eq(Booking.id, row.id));
    expect(await save(scope, at("12:02"))).toBeNull();
    expect(await read()).toMatchObject({
      status: "confirmed",
      holdExpiresAt: null,
      depositProofPublicId: final?.depositProofPublicId,
      depositProofUploadedAt: replacementAt,
    });
  });

  it("carries the original unpaid window and deposit reminder claim through a reschedule", async () => {
    const { account, professional, svc } = await seedBarber("unpaid");
    const original = await seedBooking(account.id, professional.id, {
      startsAt: at("12:00"),
      endsAt: at("12:30"),
      status: "pending_deposit",
      depositAmount: 5000,
      createdAt: new Date(NOW.getTime() - 40 * 60_000),
      holdExpiresAt: new Date(NOW.getTime() + 20 * 60_000),
      depositReminderSentAt: NOW,
      accessToken: "unpaid-private-token",
      serviceId: svc.id,
    });
    await testDb().insert(BookingReminder).values({
      accountId: account.id,
      bookingId: original.id,
      endpoint: "https://fcm.googleapis.com/device",
      p256dh: "key",
      auth: "auth",
    });

    await service().reschedule({
      token: "unpaid-private-token",
      startsAt: at("13:00"),
    });

    const replacement = await testDb().query.Booking.findFirst({
      where: eq(Booking.accessToken, "unpaid-private-token"),
    });
    expect(replacement).toMatchObject({
      createdAt: original.createdAt,
      holdExpiresAt: original.holdExpiresAt,
      depositReminderSentAt: NOW,
    });
    expect(await testDb().select().from(BookingReminder)).toMatchObject([
      { bookingId: replacement?.id },
    ]);
  });

  it("moves an uploaded proof to the replacement row without duplicating its ID", async () => {
    const { account, professional, svc } = await seedBarber("receipt");
    const original = await seedBooking(account.id, professional.id, {
      startsAt: at("12:00"),
      endsAt: at("12:30"),
      status: "pending_deposit",
      depositAmount: 5000,
      holdExpiresAt: null,
      accessToken: "receipt-private-token",
      serviceId: svc.id,
      depositProofPublicId: "test/deposit-proofs/receipt/original",
      depositProofUploadedAt: NOW,
      lateProof: true,
    });
    const result = await service().reschedule({
      token: "receipt-private-token",
      startsAt: at("13:00"),
    });
    expect(result.accessToken).toBe(original.accessToken);
    const rows = await testDb().select().from(Booking);
    expect(rows.find((row) => row.id === original.id)).toMatchObject({
      status: "cancelled",
      depositProofPublicId: null,
      depositProofUploadedAt: null,
    });
    const replacement = rows.find((row) => row.id !== original.id);
    if (!replacement) throw new Error("Expected a replacement booking");
    expect(replacement).toMatchObject({
      status: "pending_deposit",
      holdExpiresAt: null,
      depositAmount: 5000,
      depositProofPublicId: original.depositProofPublicId,
      depositProofUploadedAt: NOW,
      lateProof: true,
    });
    expect(
      (await service().get("receipt-private-token")).deposit,
    ).toMatchObject({
      proofUploaded: true,
      holdExpiresAt: null,
    });

    const repository = createPublicBookingRepository(bookingDb(), () => NOW);
    const scope = {
      accountId: account.id,
      professionalId: professional.id,
      token: "receipt-private-token",
    };
    const nextId = `test/deposit-proofs/${account.id}/${replacement.id}/new`;
    expect(
      await repository.recordDepositProof(
        { ...scope, id: original.id },
        nextId,
      ),
    ).toBeNull();
    expect(
      await repository.recordDepositProof(
        { ...scope, id: replacement.id },
        nextId,
      ),
    ).toEqual({ previousPublicId: original.depositProofPublicId });
    const corrected = await testDb().query.Booking.findFirst({
      where: eq(Booking.id, replacement.id),
    });
    expect(corrected).toMatchObject({
      depositProofPublicId: nextId,
      lateProof: true,
    });
  });

  it("finds an active slot booking only for the exact tenant, barber, start, service and phone", async () => {
    const a = await seedBarber("a");
    const b = await seedBarber("b");
    const colleague = await seedProfessional(a.account.id, "colleague");
    const phone = "5492984111222";
    const existing = await seedBooking(a.account.id, a.professional.id, {
      startsAt: at("13:00"),
      endsAt: at("13:30"),
      serviceId: a.svc.id,
      clientPhone: phone,
      accessToken: "existing-private-token",
    });
    const repository = createPublicBookingRepository(
      testDb() as unknown as Parameters<
        typeof createPublicBookingRepository
      >[0],
    );
    const find = (
      accountId = a.account.id,
      professionalId = a.professional.id,
      startsAt = existing.startsAt,
      serviceId = a.svc.id,
      clientPhone = phone,
    ) =>
      repository.findActiveSlotBooking(
        accountId,
        professionalId,
        startsAt,
        serviceId,
        clientPhone,
        at("12:00"),
      );

    expect(await find()).toEqual({
      accessToken: existing.accessToken,
      startsAt: existing.startsAt,
      endsAt: existing.endsAt,
    });
    expect(await find(b.account.id)).toBeNull();
    expect(await find(a.account.id, b.professional.id)).toBeNull();
    expect(await find(a.account.id, colleague.id)).toBeNull();
    expect(await find(a.account.id, a.professional.id, at("14:00"))).toBeNull();
    expect(
      await find(a.account.id, a.professional.id, existing.startsAt, b.svc.id),
    ).toBeNull();
    expect(
      await find(
        a.account.id,
        a.professional.id,
        existing.startsAt,
        a.svc.id,
        "5492984999999",
      ),
    ).toBeNull();

    for (const status of [
      "pending_deposit",
      "cancelled",
      "completed",
      "no_show",
    ] as const) {
      await testDb()
        .update(Booking)
        .set({ status })
        .where(eq(Booking.id, existing.id));
      expect(await find()).toEqual(
        status === "pending_deposit"
          ? {
              accessToken: existing.accessToken,
              startsAt: existing.startsAt,
              endsAt: existing.endsAt,
            }
          : null,
      );
    }
  });

  it("finds a pending_deposit hold only while it is live", async () => {
    const a = await seedBarber("a");
    const phone = "5492984111222";
    const now = new Date("2026-11-09T12:00:00Z");
    const existing = await seedBooking(a.account.id, a.professional.id, {
      startsAt: at("13:00"),
      endsAt: at("13:30"),
      serviceId: a.svc.id,
      clientPhone: phone,
      accessToken: "hold-token",
      status: "pending_deposit",
    });
    const repository = createPublicBookingRepository(
      testDb() as unknown as Parameters<
        typeof createPublicBookingRepository
      >[0],
    );
    const findWithHold = async (holdExpiresAt: Date | null) => {
      await testDb()
        .update(Booking)
        .set({ holdExpiresAt })
        .where(eq(Booking.id, existing.id));
      return repository.findActiveSlotBooking(
        a.account.id,
        a.professional.id,
        existing.startsAt,
        a.svc.id,
        phone,
        now,
      );
    };
    const found = {
      accessToken: "hold-token",
      startsAt: existing.startsAt,
      endsAt: existing.endsAt,
    };

    expect(await findWithHold(null)).toEqual(found);
    expect(await findWithHold(new Date(now.getTime() + 60_000))).toEqual(found);
    expect(await findWithHold(now)).toBeNull();
    expect(await findWithHold(new Date(now.getTime() - 60_000))).toBeNull();
  });

  describe("reschedule and cancellation window", () => {
    it("stores exactly one booking_rescheduled notice in the barber's history", async () => {
      const { svc } = await seedBarber("a");
      const first = await book("a", svc.id, at("12:00"));
      const notifications = createNotificationService({
        repository: createNotificationRepository(
          testDb() as unknown as Parameters<
            typeof createNotificationRepository
          >[0],
        ),
      });
      const withHistory = createPublicBookingService({
        phoneVerification: verifiedPhonePort(),
        repository: createPublicBookingRepository(
          testDb() as unknown as Parameters<
            typeof createPublicBookingRepository
          >[0],
        ),
        now: () => NOW,
        recordNotice: (...args) => notifications.record(...args),
      });

      await withHistory.reschedule({
        token: first.accessToken,
        startsAt: at("14:00"),
      });

      const rows = await testDb().select().from(Notification);
      expect(rows.map((r) => [r.kind, r.title])).toEqual([
        ["booking_rescheduled", "Turno reprogramado"],
      ]);
    });

    it("replaces at the phone cap, preserves the token, frees the old slot and keeps other bookings", async () => {
      const { svc } = await seedBarber("a");
      const first = await book("a", svc.id, at("12:00"));
      await book("a", svc.id, at("13:00"));
      const [before] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accessToken, first.accessToken));
      if (!before) throw new Error("missing booking");
      await testDb().insert(BookingReminder).values({
        accountId: before.accountId,
        bookingId: before.id,
        endpoint: "https://fcm.googleapis.com/fcm/send/x",
        p256dh: "p",
        auth: "a",
      });
      const result = await service().reschedule({
        token: first.accessToken,
        startsAt: at("14:00"),
      });
      expect(result.accessToken).toBe(first.accessToken);
      const [after] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accessToken, first.accessToken));
      // The client's reminder follows the booking to its new time.
      expect(
        (await testDb().select().from(BookingReminder)).map((r) => r.bookingId),
      ).toEqual([after?.id]);
      expect(await service().get(first.accessToken)).toMatchObject({
        startsAt: at("14:00"),
        isUpcoming: true,
      });
      const rows = await testDb().select().from(Booking);
      expect(rows.filter((r) => r.status === "confirmed")).toHaveLength(2);
      expect(
        rows.find((r) => r.startsAt.getTime() === at("12:00").getTime()),
      ).toMatchObject({
        status: "cancelled",
        cancelledBy: "client",
        accessToken: null,
      });
      expect(await starts("a", svc.id)).toContain("12:00");
      await expect(book("a", svc.id, at("15:00"))).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("rolls back cancellation and token release when replacement hits the exclusion constraint", async () => {
      const { account, professional, svc } = await seedBarber("a");
      const first = await book("a", svc.id, at("12:00"));
      await book("a", svc.id, at("14:00"), "5492984000001");
      const [old] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accessToken, first.accessToken));
      if (!old) throw new Error("missing booking");
      const repository = createPublicBookingRepository(
        testDb() as unknown as Parameters<
          typeof createPublicBookingRepository
        >[0],
      );
      await expect(
        repository.replaceBooking(
          account.id,
          professional.id,
          old.id,
          {
            kind: "appointment",
            status: "confirmed",
            serviceId: svc.id,
            startsAt: at("14:00"),
            endsAt: at("14:30"),
            accessToken: first.accessToken,
            clientPhone: old.clientPhone,
            clientName: old.clientName,
          },
          NOW,
          NOW,
        ),
      ).rejects.toBeDefined();
      expect(await service().get(first.accessToken)).toMatchObject({
        startsAt: at("12:00"),
        status: "confirmed",
      });
      expect(await testDb().select().from(Booking)).toHaveLength(2);
    });

    it("scopes replacement and cancellation by account and barber", async () => {
      const a = await seedBarber("a");
      const b = await seedBarber("b");
      const first = await book("a", a.svc.id, at("12:00"));
      const [old] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accessToken, first.accessToken));
      if (!old) throw new Error("missing booking");
      const repository = createPublicBookingRepository(
        testDb() as unknown as Parameters<
          typeof createPublicBookingRepository
        >[0],
      );
      const pairs: [string, string][] = [
        [b.account.id, b.professional.id],
        [a.account.id, b.professional.id],
        [b.account.id, a.professional.id],
      ];
      for (const [accountId, professionalId] of pairs) {
        await expect(
          repository.replaceBooking(
            accountId,
            professionalId,
            old.id,
            {
              kind: "appointment",
              status: "confirmed",
              startsAt: at("14:00"),
              endsAt: at("14:30"),
              accessToken: first.accessToken,
            },
            NOW,
            NOW,
          ),
        ).rejects.toMatchObject({ name: "BookingChangedError" });
        expect(
          await repository.markCancelledByClient(
            accountId,
            professionalId,
            old.id,
            NOW,
            NOW,
          ),
        ).toBeNull();
      }
      expect(await service().get(first.accessToken)).toMatchObject({
        status: "confirmed",
      });
    });

    it("serializes two replacements of the same row so exactly one wins", async () => {
      const { account, professional, svc } = await seedBarber("a");
      const first = await book("a", svc.id, at("12:00"));
      const [old] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accessToken, first.accessToken));
      if (!old) throw new Error("missing booking");
      const repository = createPublicBookingRepository(
        testDb() as unknown as Parameters<
          typeof createPublicBookingRepository
        >[0],
      );
      const results = await Promise.allSettled(
        ["14:00", "15:00"].map((time) =>
          repository.replaceBooking(
            account.id,
            professional.id,
            old.id,
            {
              kind: "appointment",
              status: "confirmed",
              serviceId: svc.id,
              startsAt: at(time),
              endsAt: new Date(at(time).getTime() + 1_800_000),
              accessToken: first.accessToken,
              clientPhone: old.clientPhone,
            },
            NOW,
            NOW,
          ),
        ),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(
        (await testDb().select().from(Booking)).filter(
          (r) => r.status === "confirmed",
        ),
      ).toHaveLength(1);
    });

    it("serializes a reschedule and a concurrent schedule exception: exactly one commits", async () => {
      const { account, professional, svc } = await seedBarber("a");
      const first = await book("a", svc.id, at("12:00"));
      const [old] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accessToken, first.accessToken));
      if (!old) throw new Error("missing booking");
      const repository = createPublicBookingRepository(
        testDb() as unknown as Parameters<
          typeof createPublicBookingRepository
        >[0],
      );
      const schedule = createScheduleRepository(
        testDb() as unknown as Parameters<typeof createScheduleRepository>[0],
      );

      const [moved, blocked] = await Promise.allSettled([
        repository.replaceBooking(
          account.id,
          professional.id,
          old.id,
          {
            kind: "appointment",
            status: "confirmed",
            serviceId: svc.id,
            startsAt: at("14:00"),
            endsAt: at("14:30"),
            accessToken: first.accessToken,
            clientPhone: old.clientPhone,
            createdBy: null,
          },
          NOW,
          NOW,
        ),
        schedule.insertException(account.id, professional.id, {
          kind: "break",
          startsAt: at("14:00"),
          endsAt: at("15:00"),
        }),
      ]);

      expect(
        [moved, blocked].filter((r) => r.status === "fulfilled"),
      ).toHaveLength(1);
      const rows = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accountId, account.id));
      const active = rows.filter((r) => r.status === "confirmed");
      const exceptions = await testDb().select().from(ScheduleException);
      // Whoever lost leaves no trace: either the visit moved into a free
      // 14:00, or the break exists and the visit stayed at 12:00 with its token.
      expect(active).toHaveLength(1);
      if (moved.status === "fulfilled") {
        expect(exceptions).toHaveLength(0);
        expect(active[0]?.startsAt).toEqual(at("14:00"));
      } else {
        expect(moved.reason).toBeInstanceOf(ScheduleConflictError);
        expect(exceptions).toHaveLength(1);
        expect(active[0]).toMatchObject({
          id: old.id,
          accessToken: first.accessToken,
        });
      }
    });

    it("enforces the stored window but leaves the barber's own cancellation unrestricted", async () => {
      const { account, professional, svc } = await seedBarber("a");
      const first = await book("a", svc.id, at("12:00"));
      await testDb()
        .update(Account)
        .set({ cancellationWindowHours: 120 })
        .where(eq(Account.id, account.id));
      expect(await service().get(first.accessToken)).toMatchObject({
        isUpcoming: true,
        canCancel: false,
      });
      await expect(service().cancel(first.accessToken)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      await expect(
        service().reschedule({
          token: first.accessToken,
          startsAt: at("14:00"),
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      const [old] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.accessToken, first.accessToken));
      if (!old) throw new Error("missing booking");
      const barber = createBookingService({
        repository: createBookingRepository(
          testDb() as unknown as Parameters<typeof createBookingRepository>[0],
        ),
        now: () => NOW,
      });
      await expect(
        barber.cancel(account.id, professional.id, old.id),
      ).resolves.toMatchObject({ status: "cancelled" });
    });
  });

  describe("slots", () => {
    it("offers the slot at the unpaid deposit deadline even if the expiry cron has not run", async () => {
      const { account, professional, svc } = await seedBarber("a");
      const hold = await seedBooking(account.id, professional.id, {
        startsAt: at("13:30"),
        endsAt: at("14:00"),
        status: "pending_deposit",
        holdExpiresAt: NOW,
      });

      expect(await starts("a", svc.id)).toContain("13:30");
      const [row] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.id, hold.id));
      expect(row?.status).toBe("pending_deposit");
    });

    it("offers the whole shift when nothing blocks it", async () => {
      const { svc } = await seedBarber("a");
      expect(await starts("a", svc.id)).toEqual([
        "12:00",
        "12:30",
        "13:00",
        "13:30",
        "14:00",
        "14:30",
        "15:00",
        "15:30",
      ]);
    });

    it("hides bookings, blocks, live holds and exceptions, not expired holds or cancelled ones", async () => {
      const { account, professional, svc } = await seedBarber("a");
      const seed = (over: SeedOver) =>
        seedBooking(account.id, professional.id, over);
      await seed({ startsAt: at("12:00"), endsAt: at("12:30") });
      await seed({ startsAt: at("12:30"), endsAt: at("13:00"), kind: "block" });
      await seed({
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() + 60_000),
      });
      await seed({
        startsAt: at("13:30"),
        endsAt: at("14:00"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() - 60_000),
      });
      await seed({
        startsAt: at("14:00"),
        endsAt: at("14:30"),
        status: "cancelled",
      });
      await testDb()
        .insert(ScheduleException)
        .values({
          accountId: account.id,
          professionalId: professional.id,
          kind: "break",
          startsAt: at("15:00"),
          endsAt: at("15:30"),
        });

      expect(await starts("a", svc.id)).toEqual([
        "13:30",
        "14:00",
        "14:30",
        "15:30",
      ]);
    });

    it("applies the lead time to today", async () => {
      const { account, professional, svc } = await seedBarber("a");
      await testDb().insert(WeeklySchedule).values({
        accountId: account.id,
        professionalId: professional.id,
        dayOfWeek: 4,
        startMinute: 540,
        endMinute: 780,
      });
      // now = 12:00Z, lead 30 min: the first offer is 12:30Z.
      expect((await starts("a", svc.id, "2026-11-05"))[0]).toBe("12:30");
    });

    it("never mixes in another barber's bookings", async () => {
      const a = await seedBarber("a");
      const b = await seedBarber("b");
      await seedBooking(b.account.id, b.professional.id, {
        startsAt: at("12:00"),
        endsAt: at("16:00"),
      });
      expect(await starts("a", a.svc.id)).toHaveLength(8);
      expect(await starts("b", b.svc.id)).toEqual([]);
    });

    it("rejects an inactive service, another barber's service and an inactive barber", async () => {
      const a = await seedBarber("a");
      const b = await seedBarber("b");
      await testDb()
        .update(Service)
        .set({ isActive: false })
        .where(eq(Service.id, a.svc.id));
      await expect(starts("a", a.svc.id)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(starts("a", b.svc.id)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await testDb()
        .update(Professional)
        .set({ isActive: false })
        .where(eq(Professional.id, b.professional.id));
      await expect(starts("b", b.svc.id)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "No encontramos a este profesional",
      });
    });
  });

  describe("activeSlugs", () => {
    it("lists only the pages a visitor can open, without the demo barber", async () => {
      await seedBarber("a");
      const { professional } = await seedBarber("b");
      const demo = await seedBarber("demo");
      await testDb()
        .update(Professional)
        .set({ isActive: false })
        .where(eq(Professional.id, professional.id));
      await testDb()
        .update(Professional)
        .set({ clerkUserId: "user_demo" })
        .where(eq(Professional.id, demo.professional.id));
      const svc = service({ isDemoUser: (id) => id === "user_demo" });
      const slugs = await svc.activeSlugs();
      expect(slugs).toEqual(["a"]);
      // Every listed link opens: same visibility rule as the profile page.
      for (const slug of slugs)
        await expect(svc.profile(slug)).resolves.toBeDefined();
    });
  });

  describe("profile", () => {
    it("lists only the active services and no internal ids", async () => {
      const { account, professional, svc } = await seedBarber("a");
      await testDb().insert(Service).values({
        accountId: account.id,
        professionalId: professional.id,
        name: "Barba",
        durationMin: 20,
        price: 3000,
        isActive: false,
      });
      const profile = await service().profile("a");
      expect(profile.services).toEqual([
        { id: svc.id, name: "Corte", durationMin: 30, price: 8000 },
      ]);
      expect(JSON.stringify(profile)).not.toContain(account.id);
      expect(JSON.stringify(profile)).not.toContain(professional.id);
    });

    it("returns the week's hours and the open status", async () => {
      await seedBarber("a");
      const profile = await service().profile("a");
      expect(profile.hours).toEqual([
        { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
      ]);
      expect(profile.status).toEqual({ open: false, opensAt: at("12:00") });
      expect(profile.photos).toEqual([]);
    });

    it("listWeek scopes by account and barber", async () => {
      const a = await seedBarber("a");
      const b = await seedBarber("b");
      const sameShop = await seedProfessional(a.account.id, "a2");
      await testDb().insert(WeeklySchedule).values({
        accountId: a.account.id,
        professionalId: sameShop.id,
        dayOfWeek: 2,
        startMinute: 600,
        endMinute: 700,
      });
      const repo = createPublicBookingRepository(
        testDb() as unknown as Parameters<
          typeof createPublicBookingRepository
        >[0],
      );
      expect(await repo.listWeek(a.account.id, a.professional.id)).toEqual([
        { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
      ]);
      expect(await repo.listWeek(a.account.id, b.professional.id)).toEqual([]);
      expect(await repo.listWeek(b.account.id, a.professional.id)).toEqual([]);
    });
  });

  describe("create", () => {
    it("stores a confirmed anonymous appointment with a token", async () => {
      const { account, svc } = await seedBarber("a");
      const result = await book("a", svc.id, at("13:00"));

      const [row] = await testDb().select().from(Booking);
      expect(row).toMatchObject({
        accountId: account.id,
        kind: "appointment",
        status: "confirmed",
        serviceId: svc.id,
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        clientName: "Juan",
        clientPhone: "5492984111222",
        createdBy: null,
        accessToken: result.accessToken,
      });
      expect(result.accessToken).toHaveLength(43);
      expect(await starts("a", svc.id)).not.toContain("13:00");
    });

    it("re-validates the start: off-grid, outside the shift and blocked times are refused", async () => {
      const { account, professional, svc } = await seedBarber("a");
      await seedBooking(account.id, professional.id, {
        startsAt: at("12:00"),
        endsAt: at("12:30"),
        kind: "block",
      });
      for (const startsAt of [
        at("13:10"),
        at("17:00"),
        at("12:00"),
        at("15:45"),
      ]) {
        await expect(book("a", svc.id, startsAt)).rejects.toMatchObject({
          code: "CONFLICT",
        });
      }
      expect(await testDb().select().from(Booking)).toHaveLength(1);
    });

    it("a second booking of the same slot conflicts", async () => {
      const { svc } = await seedBarber("a");
      await book("a", svc.id, at("13:00"));
      await expect(
        book("a", svc.id, at("13:00"), "5492984333444"),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("races on the same slot: exactly one wins", async () => {
      const { svc } = await seedBarber("a");
      const results = await Promise.allSettled([
        book("a", svc.id, at("14:00"), "5492984000001"),
        book("a", svc.id, at("14:00"), "5492984000002"),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({
        reason: { code: "CONFLICT" },
      });
    });

    it("limits one phone to 2 upcoming bookings per barber, not across barbers; cancelling frees one", async () => {
      const a = await seedBarber("a");
      const b = await seedBarber("b");
      const first = await book("a", a.svc.id, at("12:00"));
      await book("a", a.svc.id, at("13:00"));
      await expect(book("a", a.svc.id, at("14:00"))).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Ya tenés turnos reservados con este profesional",
      });
      await expect(book("b", b.svc.id, at("14:00"))).resolves.toBeDefined();

      await service().cancel(first.accessToken);
      await expect(book("a", a.svc.id, at("14:00"))).resolves.toBeDefined();
    });

    it("parallel creates for one phone never exceed the limit of 2", async () => {
      const { svc } = await seedBarber("a");
      const results = await Promise.allSettled(
        ["12:00", "12:30", "13:00", "13:30", "14:00", "14:30"].map((hhmm) =>
          book("a", svc.id, at(hhmm)),
        ),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
      expect(
        results.filter(
          (r) =>
            r.status === "rejected" &&
            (r.reason as { code?: string }).code === "BAD_REQUEST",
        ),
      ).toHaveLength(4);
      expect(await testDb().select().from(Booking)).toHaveLength(2);
    });

    it("ignores past bookings and other phones in the limit", async () => {
      const { account, professional, svc } = await seedBarber("a");
      for (const day of ["02", "03"]) {
        await seedBooking(account.id, professional.id, {
          startsAt: at("12:00", day),
          endsAt: at("12:30", day),
          clientPhone: "5492984111222",
        });
      }
      await book("a", svc.id, at("12:00"), "5492984999999");
      await expect(book("a", svc.id, at("13:00"))).resolves.toBeDefined();
    });

    it("rejects an inactive service", async () => {
      const { svc } = await seedBarber("a");
      await testDb()
        .update(Service)
        .set({ isActive: false })
        .where(eq(Service.id, svc.id));
      await expect(book("a", svc.id, at("13:00"))).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });
  });

  describe("get and cancel by token", () => {
    it("shows only that booking and its barber, never the phone or the token", async () => {
      const a = await seedBarber("a");
      const b = await seedBarber("b");
      const mine = await book("a", a.svc.id, at("13:00"));
      await book("b", b.svc.id, at("13:00"), "5492984777777");

      const view = await service().get(mine.accessToken);

      expect(view).toMatchObject({
        status: "confirmed",
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        clientName: "Juan",
        service: { name: "Corte", durationMin: 30, price: 8000 },
        professional: { slug: "a" },
        canCancel: true,
      });
      const json = JSON.stringify(view);
      expect(json).not.toContain("5492984111222");
      expect(json).not.toContain(mine.accessToken);
      expect(json).not.toContain('"slug":"b"');
    });

    it("an unknown token is NOT_FOUND, and a block can never be reached", async () => {
      const { account, professional } = await seedBarber("a");
      await seedBooking(account.id, professional.id, {
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        kind: "block",
        accessToken: "b".repeat(43),
      });
      await expect(service().get("c".repeat(43))).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(service().get("b".repeat(43))).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("cancel frees the slot, records the client, and is idempotent", async () => {
      const { svc } = await seedBarber("a");
      const { accessToken } = await book("a", svc.id, at("13:00"));

      const view = await service().cancel(accessToken);
      expect(view).toMatchObject({ status: "cancelled", canCancel: false });
      const [row] = await testDb().select().from(Booking);
      expect(row).toMatchObject({
        status: "cancelled",
        cancelledBy: "client",
        cancelledAt: NOW,
      });
      expect(await starts("a", svc.id)).toContain("13:00");

      await expect(service().cancel(accessToken)).resolves.toMatchObject({
        status: "cancelled",
      });
    });

    it("refuses to cancel a started or completed booking", async () => {
      const { account, professional } = await seedBarber("a");
      await seedBooking(account.id, professional.id, {
        startsAt: at("11:00", "05"),
        endsAt: at("11:30", "05"),
        accessToken: "p".repeat(43),
      });
      await seedBooking(account.id, professional.id, {
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        status: "completed",
        accessToken: "q".repeat(43),
      });
      for (const token of ["p", "q"]) {
        await expect(service().cancel(token.repeat(43))).rejects.toMatchObject({
          code: "BAD_REQUEST",
        });
      }
    });
  });
});
