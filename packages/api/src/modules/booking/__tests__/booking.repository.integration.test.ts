import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  Account,
  Booking,
  BookingReminder,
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

import { addDays, localDate } from "../../../lib/calendar-day";
import { exclusionViolation } from "../../../lib/pg-errors";
import { createScheduleRepository } from "../../schedule/schedule.repository";
import { createBookingRepository } from "../booking.repository";
import { createBookingService } from "../booking.service";

const repo = () =>
  createBookingRepository(
    testDb() as unknown as Parameters<typeof createBookingRepository>[0],
  );

const NOW = new Date("2026-11-05T12:00:00Z");
const at = (hhmm: string, day = "09") =>
  new Date(`2026-11-${day}T${hhmm}:00.000Z`);
const block = (from: string, to: string) => ({
  kind: "block" as const,
  status: "confirmed" as const,
  serviceId: null,
  startsAt: at(from),
  endsAt: at(to),
});

const seedTwoBarbers = async () => {
  const accA = await seedAccount("a");
  const accB = await seedAccount("b");
  const proA = await seedProfessional(accA.id, "pro-a");
  const proB = await seedProfessional(accB.id, "pro-b");
  return { accA, accB, proA, proB };
};

const seedService = async (
  accountId: string,
  professionalId: string,
  over: Partial<typeof Service.$inferInsert> = {},
) => {
  const [row] = await testDb()
    .insert(Service)
    .values({
      accountId,
      professionalId,
      name: "Corte",
      durationMin: 30,
      price: 8000,
      ...over,
    })
    .returning();
  if (!row) throw new Error("seedService failed");
  return row;
};

describe("booking repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("counts qualifying appointments for active services in name order, including unused services", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const used = await seedService(accA.id, proA.id);
    const unused = await seedService(accA.id, proA.id, { name: "Barba" });
    const inactive = await seedService(accA.id, proA.id, { isActive: false });

    for (const [hour, status] of [
      ["10", "confirmed"],
      ["11", "completed"],
      ["12", "no_show"],
      ["13", "cancelled"],
      ["14", "pending_deposit"],
      ["15", "expired"],
    ] as const) {
      await seedBooking(accA.id, proA.id, {
        serviceId: used.id,
        status,
        startsAt: at(`${hour}:00`),
        endsAt: at(`${hour}:30`),
      });
    }
    // Even a block linked to a service is not an appointment.
    await seedBooking(accA.id, proA.id, {
      ...block("16:00", "16:30"),
      serviceId: used.id,
    });
    await seedBooking(accA.id, proA.id, {
      serviceId: inactive.id,
      startsAt: at("17:00"),
      endsAt: at("17:30"),
    });

    expect(await repo().listActiveServicesWithUses(accA.id, proA.id)).toEqual([
      { id: unused.id, name: "Barba", durationMin: 30, price: 8000, uses: 0 },
      { id: used.id, name: "Corte", durationMin: 30, price: 8000, uses: 3 },
    ]);
  });

  it("does not return services or count bookings from another professional or account", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    const peer = await seedProfessional(accA.id, "pro-peer");
    const owned = await seedService(accA.id, proA.id);
    for (const [accountId, professionalId] of [
      [accA.id, peer.id],
      [accB.id, proB.id],
    ] as const) {
      const foreign = await seedService(accountId, professionalId);
      await seedBooking(accountId, professionalId, {
        serviceId: foreign.id,
        startsAt: at("10:00"),
        endsAt: at("10:30"),
      });
    }

    expect(await repo().listActiveServicesWithUses(accA.id, proA.id)).toEqual([
      { id: owned.id, name: "Corte", durationMin: 30, price: 8000, uses: 0 },
    ]);
    expect(await repo().listActiveServicesWithUses(accA.id, proB.id)).toEqual(
      [],
    );
  });

  it("stores overlapping history as completed with a warning, real creation time and service-date statistics", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    const svc = await seedService(accA.id, proA.id);
    const current = new Date();
    const startsAt = new Date(current.getTime() - 10 * 365 * 86_400_000);
    const service = createBookingService({
      repository: repo(),
      now: () => current,
    });
    const input = {
      serviceId: svc.id,
      startsAt,
      clientName: "Historical client",
    };
    // createdAt is the database's default, so compare with the database clock,
    // never the runner's (they can drift apart).
    const dbClock = await testDb().execute<{ now: Date | string }>(
      sql`select now() as now`,
    );
    const insertedAfter = new Date(dbClock.rows[0]?.now ?? 0);
    const first = await service.createAppointment(
      accA.id,
      proA.id,
      "user_a",
      input,
    );
    // A retried save (double submit, lost response) returns the same visit.
    const retry = await service.createAppointment(
      accA.id,
      proA.id,
      "user_a",
      input,
    );
    const second = await service.createAppointment(accA.id, proA.id, "user_a", {
      ...input,
      clientName: "Another client",
    });
    expect(first).toMatchObject({ status: "completed", overlapWarning: false });
    expect(retry).toMatchObject({ id: first.id, overlapWarning: false });
    expect(second).toMatchObject({ status: "completed", overlapWarning: true });
    const rows = await testDb()
      .select()
      .from(Booking)
      .where(eq(Booking.accountId, accA.id));
    expect(
      rows.every(
        (row) =>
          row.createdAt >= insertedAfter &&
          row.startsAt.getTime() === startsAt.getTime(),
      ),
    ).toBe(true);
    expect(
      await repo().listAttendance(
        accA.id,
        proA.id,
        startsAt,
        new Date(startsAt.getTime() + 86_400_000),
      ),
    ).toHaveLength(2);
    expect(
      await repo().listAttendance(
        accA.id,
        proA.id,
        current,
        new Date(current.getTime() + 86_400_000),
      ),
    ).toHaveLength(0);
    expect(await testDb().select().from(BookingReminder)).toHaveLength(0);
    const date = localDate(startsAt, "America/Argentina/Buenos_Aires");
    expect(
      await service.incomeSummary(accA.id, proA.id, date, addDays(date, 1)),
    ).toEqual({ clients: 2, expected: 16000, collected: 16000 });
    expect(
      await service.attendanceStats(accA.id, proA.id, date, addDays(date, 1)),
    ).toMatchObject({ noShow: 0, unmarked: 0, underLead: { total: 2 } });
    const foreign = await seedService(accB.id, proB.id);
    await expect(
      service.createAppointment(accA.id, proA.id, "user_a", {
        ...input,
        serviceId: foreign.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns the confirmed visit when a retry arrives after it ended, without a duplicate", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const svc = await seedService(accA.id, proA.id);
    const startsAt = new Date(Date.now() - 2 * 3_600_000);
    let clock = new Date(startsAt.getTime() + 29 * 60_000);
    const service = createBookingService({
      repository: repo(),
      now: () => clock,
    });
    const input = { serviceId: svc.id, startsAt, clientName: "Walk-in" };

    // Saved at 10:29 of a 10:00-10:30 visit: still in progress, so confirmed.
    const first = await service.createAppointment(
      accA.id,
      proA.id,
      "user_a",
      input,
    );
    // The response is lost and the barber saves again at 10:31: now historical.
    clock = new Date(startsAt.getTime() + 31 * 60_000);
    const retry = await service.createAppointment(
      accA.id,
      proA.id,
      "user_a",
      input,
    );

    expect(first).toMatchObject({ status: "confirmed" });
    expect(retry).toMatchObject({ id: first.id, overlapWarning: false });
    const rows = await testDb()
      .select()
      .from(Booking)
      .where(eq(Booking.accountId, accA.id));
    expect(rows).toHaveLength(1);
  });

  it("stores one visit when the same historical save arrives twice in parallel (double submit)", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const svc = await seedService(accA.id, proA.id);
    const startsAt = new Date(Date.now() - 3 * 3_600_000);
    const service = createBookingService({ repository: repo() });
    const input = {
      serviceId: svc.id,
      startsAt,
      clientName: "Walk-in",
      clientPhone: "5491155501234",
    };

    // Completed rows bypass the exclusion constraint: only the schedule lock
    // and the identical-row lookup keep a double click from storing two visits.
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        service.createAppointment(accA.id, proA.id, "user_a", input),
      ),
    );

    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(results.every((r) => r.status === "completed")).toBe(true);
    const rows = await testDb()
      .select()
      .from(Booking)
      .where(eq(Booking.accountId, accA.id));
    expect(rows).toHaveLength(1);
  });

  it("serializes a concurrent booking and schedule exception: exactly one commits", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const schedule = createScheduleRepository(
      testDb() as unknown as Parameters<typeof createScheduleRepository>[0],
    );
    const startsAt = new Date(Date.now() + 7 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
    const results = await Promise.allSettled([
      repo().insertBooking(
        accA.id,
        proA.id,
        { kind: "appointment", status: "confirmed", startsAt, endsAt },
        new Date(),
      ),
      schedule.insertException(accA.id, proA.id, {
        kind: "break",
        startsAt,
        endsAt,
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    const bookings = await testDb()
      .select()
      .from(Booking)
      .where(eq(Booking.accountId, accA.id));
    const exceptions = await testDb()
      .select()
      .from(ScheduleException)
      .where(eq(ScheduleException.accountId, accA.id));
    expect(bookings.length + exceptions.length).toBe(1);
  });

  it("keeps an overlapping active row intact when a completed historical visit is added", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const current = new Date();
    const startsAt = new Date(current.getTime() - 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
    const existing = await seedBooking(accA.id, proA.id, { startsAt, endsAt });
    const result = await repo().insertBooking(
      accA.id,
      proA.id,
      {
        kind: "appointment",
        status: "completed",
        startsAt,
        endsAt,
      },
      current,
    );
    expect(result.overlapWarning).toBe(true);
    expect(
      (await repo().findBooking(accA.id, proA.id, existing.id))?.status,
    ).toBe("confirmed");
  });

  it("rejects a booking after an exception commits, but allows overlapping history and adjacent or foreign bookings", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    const schedule = createScheduleRepository(
      testDb() as unknown as Parameters<typeof createScheduleRepository>[0],
    );
    const now = new Date();
    const startsAt = new Date(now.getTime() - 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
    await schedule.insertException(accA.id, proA.id, {
      kind: "break",
      startsAt,
      endsAt,
    });
    const data = {
      kind: "appointment" as const,
      status: "confirmed" as const,
      startsAt,
      endsAt,
    };
    await expect(
      repo().insertBooking(accA.id, proA.id, data, now),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    expect(
      await repo().insertBooking(
        accA.id,
        proA.id,
        { ...data, status: "completed" },
        now,
      ),
    ).toMatchObject({ overlapWarning: true });
    await repo().insertBooking(accB.id, proB.id, data, now);
    await repo().insertBooking(
      accA.id,
      proA.id,
      {
        ...data,
        startsAt: endsAt,
        endsAt: new Date(endsAt.getTime() + 30 * 60_000),
      },
      now,
    );
  });

  it("lets the barber squeeze an appointment or a block into their own exception", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const svc = await seedService(accA.id, proA.id);
    const schedule = createScheduleRepository(
      testDb() as unknown as Parameters<typeof createScheduleRepository>[0],
    );
    const current = new Date();
    const startsAt = new Date(current.getTime() + 86_400_000);
    await schedule.insertException(accA.id, proA.id, {
      kind: "break",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2 * 60 * 60_000),
    });
    const service = createBookingService({
      repository: repo(),
      now: () => current,
    });

    await expect(
      service.createAppointment(accA.id, proA.id, "user_a", {
        serviceId: svc.id,
        startsAt,
        clientName: "Walk-in",
      }),
    ).resolves.toMatchObject({ status: "confirmed" });
    await expect(
      service.createBlock(accA.id, proA.id, "user_a", {
        startsAt: new Date(startsAt.getTime() + 60 * 60_000),
        endsAt: new Date(startsAt.getTime() + 90 * 60_000),
      }),
    ).resolves.toMatchObject({ kind: "block" });
  });

  it("rejects an exception after an active booking commits, but allows it after attendance is completed", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const schedule = createScheduleRepository(
      testDb() as unknown as Parameters<typeof createScheduleRepository>[0],
    );
    const now = new Date();
    const startsAt = new Date(now.getTime() - 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
    const booking = await repo().insertBooking(
      accA.id,
      proA.id,
      { kind: "appointment", status: "confirmed", startsAt, endsAt },
      now,
    );
    const exception = { kind: "break" as const, startsAt, endsAt };
    await expect(
      schedule.insertException(accA.id, proA.id, exception),
    ).rejects.toBeInstanceOf(ScheduleConflictError);
    await repo().markAttendance(accA.id, proA.id, booking.id, "completed", now);
    await expect(
      schedule.insertException(accA.id, proA.id, exception),
    ).resolves.toMatchObject(exception);
  });

  describe("insertBooking: overlap and expired holds", () => {
    it("rejects an overlapping booking with an exclusion violation", async () => {
      const { accA, proA } = await seedTwoBarbers();
      await repo().insertBooking(
        accA.id,
        proA.id,
        block("10:00", "11:00"),
        NOW,
      );

      const error = await repo()
        .insertBooking(accA.id, proA.id, block("10:30", "11:30"), NOW)
        .catch((e: unknown) => e);

      expect(exclusionViolation(error)).not.toBeNull();
    });

    it("allows back-to-back bookings (half-open ranges)", async () => {
      const { accA, proA } = await seedTwoBarbers();
      await repo().insertBooking(
        accA.id,
        proA.id,
        block("10:00", "11:00"),
        NOW,
      );

      const row = await repo().insertBooking(
        accA.id,
        proA.id,
        block("11:00", "12:00"),
        NOW,
      );

      expect(row.startsAt).toEqual(at("11:00"));
    });

    it("marks an overlapping timed-out hold expired without cancelling it, then inserts", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const hold = await seedBooking(accA.id, proA.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() - 60_000),
      });

      const row = await repo().insertBooking(
        accA.id,
        proA.id,
        block("10:00", "10:30"),
        NOW,
      );

      expect(row.status).toBe("confirmed");
      const [after] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.id, hold.id));
      expect(after?.status).toBe("expired");
      expect(after?.cancelledAt).toBeNull();
    });

    it("still conflicts with a live hold and leaves it untouched", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const hold = await seedBooking(accA.id, proA.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() + 60_000),
      });

      const error = await repo()
        .insertBooking(accA.id, proA.id, block("10:00", "10:30"), NOW)
        .catch((e: unknown) => e);

      expect(exclusionViolation(error)).not.toBeNull();
      const [after] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.id, hold.id));
      expect(after?.status).toBe("pending_deposit");
    });

    it("only marks overlapping timed-out holds expired, and only the caller's", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const expired = new Date(NOW.getTime() - 60_000);
      const elsewhere = await seedBooking(accA.id, proA.id, {
        startsAt: at("15:00"),
        endsAt: at("15:30"),
        status: "pending_deposit",
        holdExpiresAt: expired,
      });
      const other = await seedBooking(accB.id, proB.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
        status: "pending_deposit",
        holdExpiresAt: expired,
      });

      await repo().insertBooking(
        accA.id,
        proA.id,
        block("10:00", "10:30"),
        NOW,
      );

      const rows = await testDb().select().from(Booking);
      const status = (id: string) => rows.find((r) => r.id === id)?.status;
      expect(status(elsewhere.id)).toBe("pending_deposit");
      expect(status(other.id)).toBe("pending_deposit");
    });

    it("stores the note, the creator and the location snapshot", async () => {
      const { accA, proA } = await seedTwoBarbers();

      const row = await repo().insertBooking(
        accA.id,
        proA.id,
        {
          ...block("10:00", "11:00"),
          note: "Banco",
          createdBy: "user_a",
          locationName: "Centro",
        },
        NOW,
      );

      expect(row).toMatchObject({
        note: "Banco",
        createdBy: "user_a",
        locationName: "Centro",
        accountId: accA.id,
        professionalId: proA.id,
      });
    });
  });

  describe("listBookings", () => {
    const window = { from: at("03:00"), to: at("03:00", "10") };

    it("returns the barber's active bookings with their service, ordered by start", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const svc = await seedService(accA.id, proA.id);
      await repo().insertBooking(
        accA.id,
        proA.id,
        block("15:00", "16:00"),
        NOW,
      );
      await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        serviceId: svc.id,
        clientName: "Juan",
        // Booked before the service went up to 8000: the day summary reads this.
        price: 7000,
      });

      const rows = await repo().listBookings(
        accA.id,
        proA.id,
        window.from,
        window.to,
        NOW,
      );

      expect(rows.map((r) => r.booking.kind)).toEqual(["appointment", "block"]);
      expect(rows[0]?.booking.price).toBe(7000);
      expect(rows[0]?.service).toEqual({
        id: svc.id,
        name: "Corte",
        durationMin: 30,
        price: 8000,
      });
      expect(rows[1]?.service).toBeNull();
    });

    it("carries the client's push device: its id, or null without one", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const asked = await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("13:30"),
      });
      await seedBooking(accA.id, proA.id, {
        startsAt: at("14:00"),
        endsAt: at("14:30"),
      });
      await testDb().insert(BookingReminder).values({
        accountId: accA.id,
        bookingId: asked.id,
        endpoint: "https://fcm.googleapis.com/fcm/send/1",
        p256dh: "k",
        auth: "a",
        sentAt: NOW,
      });

      const rows = await repo().listBookings(
        accA.id,
        proA.id,
        window.from,
        window.to,
        NOW,
      );

      expect(rows.map((r) => r.pushDevice)).toEqual([expect.any(String), null]);
    });

    it("hides cancelled bookings and expired holds, keeps live holds", async () => {
      const { accA, proA } = await seedTwoBarbers();
      await seedBooking(accA.id, proA.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
        status: "cancelled",
      });
      await seedBooking(accA.id, proA.id, {
        startsAt: at("11:00"),
        endsAt: at("11:30"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() - 1),
      });
      const live = await seedBooking(accA.id, proA.id, {
        startsAt: at("12:00"),
        endsAt: at("12:30"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() + 60_000),
      });
      await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        status: "expired",
        holdExpiresAt: NOW,
      });

      const rows = await repo().listBookings(
        accA.id,
        proA.id,
        window.from,
        window.to,
        NOW,
      );

      expect(rows.map((r) => r.booking.id)).toEqual([live.id]);
    });

    it("uses a half-open window: touching edges are outside, straddlers inside", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const sibling = await seedProfessional(accA.id, "pro-a2");
      // Same range on purpose for two barbers: the constraint is per barber.
      await seedBooking(accA.id, proA.id, {
        startsAt: at("02:00"),
        endsAt: at("03:00"),
      });
      await seedBooking(accA.id, proA.id, {
        startsAt: at("03:00", "10"),
        endsAt: at("04:00", "10"),
      });
      const straddle = await seedBooking(accA.id, sibling.id, {
        startsAt: at("02:30"),
        endsAt: at("03:30"),
      });
      const list = (professionalId: string) =>
        repo().listBookings(
          accA.id,
          professionalId,
          window.from,
          window.to,
          NOW,
        );

      expect(await list(proA.id)).toEqual([]);
      expect((await list(sibling.id)).map((r) => r.booking.id)).toEqual([
        straddle.id,
      ]);
    });

    it("never returns another account's or another barber's bookings", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const mine = await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("14:00"),
      });
      await seedBooking(accB.id, proB.id, {
        startsAt: at("15:00"),
        endsAt: at("16:00"),
      });
      const sibling = await seedProfessional(accA.id, "pro-a2");
      await seedBooking(accA.id, sibling.id, {
        startsAt: at("17:00"),
        endsAt: at("18:00"),
      });

      const list = (accountId: string, professionalId: string) =>
        repo().listBookings(
          accountId,
          professionalId,
          window.from,
          window.to,
          NOW,
        );

      expect((await list(accA.id, proA.id)).map((r) => r.booking.id)).toEqual([
        mine.id,
      ]);
      expect(await list(accA.id, proB.id)).toEqual([]);
      expect(await list(accB.id, proA.id)).toEqual([]);
    });
  });

  describe("cancel scoping", () => {
    it("findBooking and markCancelled only see the caller's own booking", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const theirs = await seedBooking(accB.id, proB.id, {
        startsAt: at("13:00"),
        endsAt: at("14:00"),
      });

      expect(await repo().findBooking(accA.id, proA.id, theirs.id)).toBeNull();
      expect(await repo().findBooking(accA.id, proB.id, theirs.id)).toBeNull();
      expect(await repo().findBooking(accB.id, proA.id, theirs.id)).toBeNull();
      expect(
        await repo().markCancelled(accA.id, proA.id, theirs.id, NOW),
      ).toBeNull();
      expect(
        await repo().markCancelled(accB.id, proA.id, theirs.id, NOW),
      ).toBeNull();

      const [after] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.id, theirs.id));
      expect(after?.status).toBe("confirmed");
    });

    it("markCancelled records who and when, and frees the slot", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const mine = await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("14:00"),
      });

      const row = await repo().markCancelled(
        accA.id,
        proA.id,
        mine.id,
        NOW,
        "Cambio de horario",
      );

      expect(row).toMatchObject({
        status: "cancelled",
        cancelledBy: "professional",
        cancelledAt: NOW,
        cancellationReason: "Cambio de horario",
      });
      // The EXCLUDE constraint ignores cancelled rows: the slot can be reused.
      await expect(
        repo().insertBooking(accA.id, proA.id, block("13:00", "14:00"), NOW),
      ).resolves.toBeDefined();
    });
  });

  it("claims a professional cancellation once, scoped to its account and professional", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    const r = repo();
    const booking = await seedBooking(accA.id, proA.id, {
      startsAt: at("13:00"),
      endsAt: at("14:00"),
    });
    expect(
      await r.claimCancellationNotice(accA.id, proA.id, booking.id, NOW),
    ).toBe(false);
    await r.markCancelled(accA.id, proA.id, booking.id, NOW);
    expect(
      await r.claimCancellationNotice(accB.id, proA.id, booking.id, NOW),
    ).toBe(false);
    expect(
      await r.claimCancellationNotice(accA.id, proB.id, booking.id, NOW),
    ).toBe(false);

    const claims = await Promise.all([
      r.claimCancellationNotice(accA.id, proA.id, booking.id, NOW),
      r.claimCancellationNotice(accA.id, proA.id, booking.id, NOW),
    ]);
    expect(claims.sort()).toEqual([false, true]);
    await r.releaseCancellationNotice(
      accA.id,
      proA.id,
      booking.id,
      at("12:00"),
    );
    await r.releaseCancellationNotice(accB.id, proA.id, booking.id, NOW);
    expect(await r.findBooking(accA.id, proA.id, booking.id)).toMatchObject({
      cancellationNoticeSentAt: NOW,
    });
    await r.releaseCancellationNotice(accA.id, proA.id, booking.id, NOW);
    expect(await r.findBooking(accA.id, proA.id, booking.id)).toMatchObject({
      cancellationNoticeSentAt: null,
    });
  });

  describe("markCancelled: status guard", () => {
    it("does not overwrite an elapsed deposit hold when a stale cancellation arrives", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const hold = await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("13:30"),
        status: "pending_deposit",
        holdExpiresAt: NOW,
      });
      await expect(
        repo().markCancelled(accA.id, proA.id, hold.id, NOW),
      ).resolves.toBeNull();
      const [row] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.id, hold.id));
      expect(row?.status).toBe("pending_deposit");
    });

    it("does not cancel a completed or no_show booking, nor touch a cancelled one", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const later = new Date(NOW.getTime() + 60_000);
      for (const [i, status] of (
        ["completed", "no_show", "cancelled"] as const
      ).entries()) {
        const row = await seedBooking(accA.id, proA.id, {
          startsAt: at(`1${i}:00`),
          endsAt: at(`1${i}:30`),
          status,
        });

        expect(
          await repo().markCancelled(accA.id, proA.id, row.id, later),
        ).toBeNull();

        const [after] = await testDb()
          .select()
          .from(Booking)
          .where(eq(Booking.id, row.id));
        expect(after?.status).toBe(status);
        expect(after?.cancelledAt).toBeNull();
      }
    });
  });

  describe("markAttendance: guard and scoping", () => {
    const after = new Date("2026-11-10T00:00:00Z");
    const statusOf = async (id: string) => {
      const [row] = await testDb()
        .select()
        .from(Booking)
        .where(eq(Booking.id, id));
      return row;
    };

    it("marks a started appointment, records when, and allows correcting it", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const mine = await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("14:00"),
      });

      const first = await repo().markAttendance(
        accA.id,
        proA.id,
        mine.id,
        "no_show",
        after,
      );
      expect(first).toMatchObject({
        status: "no_show",
        attendanceMarkedAt: after,
      });
      const fixed = await repo().markAttendance(
        accA.id,
        proA.id,
        mine.id,
        "completed",
        after,
      );
      expect(fixed?.status).toBe("completed");
    });

    it("allows only no-show on a started receipt awaiting deposit review", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const submitted = await seedBooking(accA.id, proA.id, {
        startsAt: new Date(after.getTime() - 60_000),
        endsAt: new Date(after.getTime() + 29 * 60_000),
        status: "pending_deposit",
        depositProofUploadedAt: new Date(after.getTime() - 120_000),
      });
      await expect(
        repo().markAttendance(
          accA.id,
          proA.id,
          submitted.id,
          "completed",
          after,
        ),
      ).resolves.toBeNull();
      await expect(
        repo().markAttendance(accA.id, proA.id, submitted.id, "no_show", after),
      ).resolves.toMatchObject({
        status: "no_show",
        attendanceMarkedAt: after,
      });
    });

    it("never marks a future, cancelled, held or block booking, nor another barber's", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const theirs = await seedBooking(accB.id, proB.id, {
        startsAt: at("09:00"),
        endsAt: at("09:30"),
      });
      const rows = [
        await seedBooking(accA.id, proA.id, {
          startsAt: at("10:00", "11"),
          endsAt: at("10:30", "11"),
        }),
        await seedBooking(accA.id, proA.id, {
          startsAt: at("11:00"),
          endsAt: at("11:30"),
          status: "cancelled",
        }),
        await seedBooking(accA.id, proA.id, {
          startsAt: at("12:00"),
          endsAt: at("12:30"),
          status: "pending_deposit",
        }),
        await seedBooking(accA.id, proA.id, {
          ...block("13:00", "13:30"),
        }),
      ];

      for (const row of rows) {
        expect(
          await repo().markAttendance(
            accA.id,
            proA.id,
            row.id,
            "no_show",
            after,
          ),
        ).toBeNull();
        expect((await statusOf(row.id))?.attendanceMarkedAt).toBeNull();
      }
      expect(
        await repo().markAttendance(
          accA.id,
          proA.id,
          theirs.id,
          "no_show",
          after,
        ),
      ).toBeNull();
      expect((await statusOf(theirs.id))?.status).toBe("confirmed");
    });
  });

  describe("listAttendance", () => {
    it("returns the barber's appointments in [from, to) with their service price", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const service = await seedService(accA.id, proA.id, { price: 9000 });
      await seedBooking(accB.id, proB.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
      });
      await seedBooking(accA.id, proA.id, {
        serviceId: service.id,
        startsAt: at("10:00"),
        endsAt: at("10:30"),
        status: "no_show",
      });
      await seedBooking(accA.id, proA.id, {
        startsAt: at("11:00"),
        endsAt: at("11:30"),
        status: "cancelled",
      });
      await seedBooking(accA.id, proA.id, block("12:00", "12:30"));
      // Touching the end of the window: outside.
      await seedBooking(accA.id, proA.id, {
        startsAt: at("00:00", "10"),
        endsAt: at("00:30", "10"),
      });

      const rows = await repo().listAttendance(
        accA.id,
        proA.id,
        at("00:00"),
        at("00:00", "10"),
      );

      expect(rows).toEqual([
        {
          startsAt: at("10:00"),
          createdAt: expect.any(Date),
          status: "no_show",
          price: 9000,
        },
      ]);
    });

    it("prefers the price stored on the booking over the service's current one", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const service = await seedService(accA.id, proA.id, { price: 9000 });
      await seedBooking(accA.id, proA.id, {
        serviceId: service.id,
        startsAt: at("10:00"),
        endsAt: at("10:30"),
        status: "no_show",
        price: 7000,
      });
      await seedBooking(accA.id, proA.id, {
        serviceId: service.id,
        startsAt: at("11:00"),
        endsAt: at("11:30"),
        status: "no_show",
      });

      const rows = await repo().listAttendance(
        accA.id,
        proA.id,
        at("00:00"),
        at("00:00", "10"),
      );

      expect(rows.map((r) => r.price)).toEqual([7000, 9000]);
    });
  });

  describe("listReminderCandidates", () => {
    const DEVICE = { endpoint: "https://push/1", p256dh: "k", auth: "a" };
    const appt = (hhmm: string, over = {}) => ({
      startsAt: at(hhmm),
      endsAt: at(hhmm.replace(/:00$/, ":30")),
      clientName: "Ana",
      clientPhone: "+54 9 299 555 0000",
      ...over,
    });

    it("lists the barber's active, unreminded appointments with a phone, flagging push devices", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const service = await seedService(accA.id, proA.id);
      const ok = await seedBooking(accA.id, proA.id, {
        ...appt("10:00"),
        serviceId: service.id,
      });
      const hold = await seedBooking(accA.id, proA.id, {
        ...appt("11:00"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() + 60_000),
      });
      await seedBooking(accA.id, proA.id, {
        ...appt("12:00"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() - 1),
      });
      await seedBooking(accA.id, proA.id, {
        ...appt("13:00"),
        status: "cancelled",
      });
      await seedBooking(accA.id, proA.id, {
        ...appt("14:00"),
        reminderSentAt: NOW,
        reminderChannel: "whatsapp_manual",
      });
      const pushed = await seedBooking(accA.id, proA.id, appt("15:00"));
      await testDb()
        .insert(BookingReminder)
        .values({ accountId: accA.id, bookingId: pushed.id, ...DEVICE });
      await seedBooking(accA.id, proA.id, appt("16:00", { clientPhone: null }));
      await seedBooking(accA.id, proA.id, {
        ...block("17:00", "17:30"),
        clientPhone: "+54 9 299 555 0000",
      });
      await seedBooking(accB.id, proB.id, appt("10:00"));
      // Starts at the end of the window: outside.
      await seedBooking(accA.id, proA.id, {
        ...appt("00:00"),
        startsAt: at("00:00", "10"),
        endsAt: at("00:30", "10"),
      });

      const rows = await repo().listReminderCandidates(
        accA.id,
        proA.id,
        at("00:00"),
        at("00:00", "10"),
        NOW,
      );

      expect(rows).toEqual([
        {
          id: ok.id,
          startsAt: ok.startsAt,
          createdAt: expect.any(Date),
          clientName: "Ana",
          clientPhone: "+54 9 299 555 0000",
          serviceName: "Corte",
          professionalName: expect.any(String),
          hasPush: false,
        },
        expect.objectContaining({ id: hold.id, serviceName: null }),
        // The service decides whether a run is left to push it.
        expect.objectContaining({ id: pushed.id, hasPush: true }),
      ]);
    });
  });

  describe("markReminderSent: claim and scoping", () => {
    it("records nothing for a cancelled booking or an expired deposit hold", async () => {
      const { accA, proA } = await seedTwoBarbers();
      const cancelled = await seedBooking(accA.id, proA.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
        status: "cancelled",
      });
      const lapsedHold = await seedBooking(accA.id, proA.id, {
        startsAt: at("11:00"),
        endsAt: at("11:30"),
        status: "pending_deposit",
        holdExpiresAt: NOW,
      });
      const liveHold = await seedBooking(accA.id, proA.id, {
        startsAt: at("12:00"),
        endsAt: at("12:30"),
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() + 60_000),
      });

      for (const overPush of [false, true]) {
        expect(
          await repo().markReminderSent(
            accA.id,
            proA.id,
            cancelled.id,
            NOW,
            overPush,
          ),
        ).toBeNull();
        expect(
          await repo().markReminderSent(
            accA.id,
            proA.id,
            lapsedHold.id,
            NOW,
            overPush,
          ),
        ).toBeNull();
      }
      expect(
        await repo().markReminderSent(accA.id, proA.id, liveHold.id, NOW),
      ).toMatchObject({ id: liveHold.id, reminderChannel: "whatsapp_manual" });
    });

    it("claims once as whatsapp_manual, never another barber's nor a reminded one", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const mine = await seedBooking(accA.id, proA.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
      });
      const theirs = await seedBooking(accB.id, proB.id, {
        startsAt: at("10:00"),
        endsAt: at("10:30"),
      });
      const pushed = await seedBooking(accA.id, proA.id, {
        startsAt: at("11:00"),
        endsAt: at("11:30"),
        reminderSentAt: NOW,
        reminderChannel: "push",
      });
      const later = new Date(NOW.getTime() + 60_000);

      expect(
        await repo().markReminderSent(accA.id, proA.id, mine.id, NOW),
      ).toEqual({
        id: mine.id,
        reminderSentAt: NOW,
        reminderChannel: "whatsapp_manual",
      });
      // A second tap does not move the first claim.
      expect(
        await repo().markReminderSent(accA.id, proA.id, mine.id, later),
      ).toBeNull();
      expect(
        await repo().markReminderSent(accA.id, proA.id, theirs.id, NOW),
      ).toBeNull();
      expect(
        await repo().markReminderSent(accA.id, proA.id, pushed.id, NOW),
      ).toBeNull();
      // Push still due: the barber's WhatsApp must not cancel it.
      const withDevice = await seedBooking(accA.id, proA.id, {
        startsAt: at("12:00"),
        endsAt: at("12:30"),
      });
      await testDb().insert(BookingReminder).values({
        accountId: accA.id,
        bookingId: withDevice.id,
        endpoint: "https://push/1",
        p256dh: "k",
        auth: "a",
      });
      expect(
        await repo().markReminderSent(accA.id, proA.id, withDevice.id, NOW),
      ).toBeNull();
      // No run left to push it: the service claims over the device.
      const overPush = await seedBooking(accA.id, proA.id, {
        startsAt: at("13:00"),
        endsAt: at("13:30"),
      });
      await testDb().insert(BookingReminder).values({
        accountId: accA.id,
        bookingId: overPush.id,
        endpoint: "https://push/2",
        p256dh: "k",
        auth: "a",
      });
      expect(
        await repo().markReminderSent(accA.id, proA.id, overPush.id, NOW, true),
      ).toMatchObject({ id: overPush.id, reminderChannel: "whatsapp_manual" });

      const rows = await testDb()
        .select({
          id: Booking.id,
          at: Booking.reminderSentAt,
          channel: Booking.reminderChannel,
        })
        .from(Booking);
      expect(rows).toEqual(
        expect.arrayContaining([
          { id: mine.id, at: NOW, channel: "whatsapp_manual" },
          { id: theirs.id, at: null, channel: null },
          { id: pushed.id, at: NOW, channel: "push" },
          { id: withDevice.id, at: null, channel: null },
        ]),
      );
    });
  });

  describe("read scoping", () => {
    it("findService, listWeekly and listExceptions are scoped", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const svcB = await seedService(accB.id, proB.id);
      await testDb().insert(WeeklySchedule).values({
        accountId: accB.id,
        professionalId: proB.id,
        dayOfWeek: 1,
        startMinute: 540,
        endMinute: 780,
      });
      await testDb()
        .insert(ScheduleException)
        .values({
          accountId: accB.id,
          professionalId: proB.id,
          kind: "break",
          startsAt: at("13:00"),
          endsAt: at("14:00"),
        });

      expect(await repo().findService(accA.id, proA.id, svcB.id)).toBeNull();
      expect(await repo().findService(accA.id, proB.id, svcB.id)).toBeNull();
      expect((await repo().findService(accB.id, proB.id, svcB.id))?.id).toBe(
        svcB.id,
      );
      expect(await repo().listWeekly(accA.id, proA.id, 1)).toEqual([]);
      expect(await repo().listWeekly(accA.id, proB.id, 1)).toEqual([]);
      expect(await repo().listWeekly(accB.id, proB.id, 1)).toHaveLength(1);
      const range = [at("00:00"), at("00:00", "10")] as const;
      expect(await repo().listExceptions(accA.id, proB.id, ...range)).toEqual(
        [],
      );
      expect(
        await repo().listExceptions(accB.id, proB.id, ...range),
      ).toHaveLength(1);
    });

    it("findAccount returns the zone and location of that account only", async () => {
      const { accA } = await seedTwoBarbers();
      await testDb()
        .update(Account)
        .set({ locationName: "Centro", locationAddress: "Roca 1" })
        .where(eq(Account.id, accA.id));

      expect(await repo().findAccount(accA.id)).toEqual({
        timezone: "America/Argentina/Buenos_Aires",
        locationName: "Centro",
        locationAddress: "Roca 1",
      });
    });
  });

  describe("service.day across a DST change (America/Santiago)", () => {
    it("includes bookings by the local-day window, 23h on spring-forward", async () => {
      const accA = await seedAccount("santiago");
      await testDb()
        .update(Account)
        .set({ timezone: "America/Santiago" })
        .where(eq(Account.id, accA.id));
      const proA = await seedProfessional(accA.id, "pro-s");
      const day = (iso: string) => new Date(iso);
      // Window for 2026-09-06: 04:00Z (01:00 local, 00:00 does not exist) to 2026-09-07T03:00Z.
      const before = await seedBooking(accA.id, proA.id, {
        startsAt: day("2026-09-06T03:00:00Z"),
        endsAt: day("2026-09-06T04:00:00Z"),
      });
      const first = await seedBooking(accA.id, proA.id, {
        startsAt: day("2026-09-06T04:00:00Z"),
        endsAt: day("2026-09-06T05:00:00Z"),
      });
      const last = await seedBooking(accA.id, proA.id, {
        startsAt: day("2026-09-07T02:00:00Z"),
        endsAt: day("2026-09-07T03:00:00Z"),
      });
      const after = await seedBooking(accA.id, proA.id, {
        startsAt: day("2026-09-07T03:00:00Z"),
        endsAt: day("2026-09-07T04:00:00Z"),
      });
      // 2026-09-06 is a Sunday (0).
      await testDb().insert(WeeklySchedule).values({
        accountId: accA.id,
        professionalId: proA.id,
        dayOfWeek: 0,
        startMinute: 600,
        endMinute: 720,
      });

      const service = createBookingService({
        repository: repo(),
        now: () => NOW,
      });
      const result = await service.day(accA.id, proA.id, "2026-09-06");

      const ids = result.bookings.map((b) => b.id);
      expect(ids).toEqual([first.id, last.id]);
      expect(ids).not.toContain(before.id);
      expect(ids).not.toContain(after.id);
      // 10:00-12:00 local on 2026-09-06 is UTC-3 after the change.
      expect(result.openRanges).toEqual([
        {
          startsAt: day("2026-09-06T13:00:00Z"),
          endsAt: day("2026-09-06T15:00:00Z"),
        },
      ]);
    });
  });
  describe("listClients", () => {
    it("groups the barber's appointments by number, else by name, newest first", async () => {
      const { accA, accB, proA, proB } = await seedTwoBarbers();
      const appt = (day: string, over: Partial<typeof Booking.$inferInsert>) =>
        seedBooking(accA.id, proA.id, {
          startsAt: at("10:00", day),
          endsAt: at("10:30", day),
          ...over,
        });
      // Same digits, different spelling: one client, latest name wins.
      await appt("02", {
        clientName: "Juan",
        clientPhone: "+54 9 2984 12-3456",
      });
      await appt("03", {
        clientName: "Juan Pérez",
        clientPhone: "5492984123456",
        status: "cancelled",
      });
      // No number: grouped by the name, ignoring case and spaces.
      await appt("04", { clientName: "Ana ", clientPhone: null });
      await appt("06", { clientName: "ana", clientPhone: "" });
      // Not clients: a block, and another barber's appointment.
      await seedBooking(accA.id, proA.id, block("12:00", "12:30"));
      await seedBooking(accB.id, proB.id, {
        startsAt: at("10:00", "07"),
        endsAt: at("10:30", "07"),
        clientName: "Otro",
        clientPhone: "111",
      });

      const rows = await repo().listClients(accA.id, proA.id);

      expect(rows).toEqual([
        {
          name: "ana",
          key: "name:ana",
          recordId: expect.any(String),
          phone: null,
          bookings: 2,
          lastStartsAt: at("10:00", "06"),
        },
        {
          name: "Juan Pérez",
          key: "5492984123456",
          recordId: expect.any(String),
          phone: "5492984123456",
          bookings: 2,
          lastStartsAt: at("10:00", "03"),
        },
      ]);
    });
  });
});
