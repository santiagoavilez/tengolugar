import { TZDate } from "@date-fns/tz";
import { TRPCError } from "@trpc/server";

import type { BookingData, BookingRepository } from "./booking.repository";
import { exclusionViolation } from "../../lib/pg-errors";

export interface BookingServiceDeps {
  repository: BookingRepository;
  /** Injected so tests (and the hold-expiry rule) do not depend on the clock. */
  now?: () => Date;
}

export interface TimeRange {
  startsAt: Date;
  endsAt: Date;
}

const MS_PER_MIN = 60_000;

const notFound = (message: string) =>
  new TRPCError({ code: "NOT_FOUND", message });

const slotTaken = () =>
  new TRPCError({ code: "CONFLICT", message: "Ese horario ya está ocupado" });

// Half-open ranges: whatever the blockers leave of `range`, in order.
const subtract = (range: TimeRange, blockers: TimeRange[]): TimeRange[] =>
  blockers
    .filter((b) => b.startsAt < range.endsAt && b.endsAt > range.startsAt)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .reduce<TimeRange[]>(
      (free, b) =>
        free.flatMap((r) => {
          if (b.startsAt >= r.endsAt || b.endsAt <= r.startsAt) return [r];
          const parts: TimeRange[] = [];
          if (b.startsAt > r.startsAt)
            parts.push({ startsAt: r.startsAt, endsAt: b.startsAt });
          if (b.endsAt < r.endsAt)
            parts.push({ startsAt: b.endsAt, endsAt: r.endsAt });
          return parts;
        }),
      [range],
    );

type BookingRow = Awaited<ReturnType<BookingRepository["insertBooking"]>>;

// Explicit shape: never leak accessToken or deposit data to the client.
const toBookingView = (
  b: BookingRow,
  service: { id: string; name: string; durationMin: number } | null,
) => ({
  id: b.id,
  kind: b.kind,
  status: b.status,
  startsAt: b.startsAt,
  endsAt: b.endsAt,
  note: b.note,
  clientName: b.clientName,
  clientPhone: b.clientPhone,
  service,
});

export const createBookingService = ({
  repository,
  now = () => new Date(),
}: BookingServiceDeps) => {
  // Overlap is decided by Postgres (EXCLUDE constraint), never by a pre-check.
  const insert = async (
    accountId: string,
    professionalId: string,
    data: BookingData,
  ) => {
    try {
      return await repository.insertBooking(
        accountId,
        professionalId,
        data,
        now(),
      );
    } catch (error) {
      if (exclusionViolation(error)) throw slotTaken();
      throw error;
    }
  };

  /** Everything the day view needs, for the local day `date` of the account zone. */
  const day = async (
    accountId: string,
    professionalId: string,
    date: string,
  ) => {
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");

    const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    // Wall-clock minute-of-day -> instant (a DST gap shifts to the next valid time).
    const at = (minute: number) =>
      new Date(
        new TZDate(y, m - 1, d, 0, minute, 0, account.timezone).getTime(),
      );
    const from = at(0);
    const to = at(1440);

    const [weekly, exceptions, rows] = await Promise.all([
      repository.listWeekly(accountId, professionalId, dayOfWeek),
      repository.listExceptions(accountId, professionalId, from, to),
      repository.listBookings(accountId, professionalId, from, to, now()),
    ]);

    const openRanges = weekly.flatMap((shift) =>
      subtract(
        { startsAt: at(shift.startMinute), endsAt: at(shift.endMinute) },
        exceptions,
      ),
    );

    return {
      timezone: account.timezone,
      date,
      openRanges,
      exceptions: exceptions.map((e) => ({
        id: e.id,
        kind: e.kind,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        note: e.note,
      })),
      bookings: rows.map(({ booking, service, reminder }) => ({
        ...toBookingView(booking, service),
        // So the barber knows whether to remind the client by WhatsApp.
        reminder: !reminder
          ? ("none" as const)
          : reminder.sentAt
            ? ("sent" as const)
            : ("on" as const),
      })),
    };
  };

  /**
   * Blocks and appointments may be created outside the open hours on purpose:
   * the barber can squeeze someone in. Only a real overlap is refused.
   */
  const createBlock = async (
    accountId: string,
    professionalId: string,
    clerkUserId: string,
    input: { startsAt: Date; endsAt: Date; note?: string },
  ) =>
    toBookingView(
      await insert(accountId, professionalId, {
        kind: "block",
        status: "confirmed",
        serviceId: null,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        note: input.note,
        createdBy: clerkUserId,
      }),
      null,
    );

  const createAppointment = async (
    accountId: string,
    professionalId: string,
    clerkUserId: string,
    input: {
      serviceId: string;
      startsAt: Date;
      clientName: string;
      clientPhone?: string;
    },
  ) => {
    const service = await repository.findService(
      accountId,
      professionalId,
      input.serviceId,
    );
    if (!service) throw notFound("Servicio no encontrado");
    if (!service.isActive)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Ese servicio está desactivado",
      });
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");

    const created = await insert(accountId, professionalId, {
      kind: "appointment",
      status: "confirmed",
      serviceId: service.id,
      startsAt: input.startsAt,
      endsAt: new Date(
        input.startsAt.getTime() + service.durationMin * MS_PER_MIN,
      ),
      clientName: input.clientName,
      clientPhone: input.clientPhone,
      locationName: account.locationName,
      locationAddress: account.locationAddress,
      createdBy: clerkUserId,
    });
    return toBookingView(created, {
      id: service.id,
      name: service.name,
      durationMin: service.durationMin,
    });
  };

  const refuseFinished = () =>
    new TRPCError({
      code: "BAD_REQUEST",
      message: "Este turno ya no se puede cancelar",
    });

  /** Cancelling a cancelled booking is a no-op; finished ones are refused. */
  const cancel = async (
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const booking = await repository.findBooking(accountId, professionalId, id);
    if (!booking) throw notFound("Turno no encontrado");
    if (booking.status === "cancelled")
      return { id: booking.id, status: booking.status };
    if (booking.status === "completed" || booking.status === "no_show")
      throw refuseFinished();
    const cancelled = await repository.markCancelled(
      accountId,
      professionalId,
      id,
      now(),
    );
    if (cancelled) return { id: cancelled.id, status: cancelled.status };
    // The guarded UPDATE lost a race: decide from what the row is now.
    const current = await repository.findBooking(accountId, professionalId, id);
    if (!current) throw notFound("Turno no encontrado");
    if (current.status === "cancelled")
      return { id: current.id, status: current.status };
    throw refuseFinished();
  };

  return { day, createBlock, createAppointment, cancel };
};
export type BookingService = ReturnType<typeof createBookingService>;
