import { TZDate } from "@date-fns/tz";
import { TRPCError } from "@trpc/server";

import {
  BookingDurationSchema,
  CancellationReasonSchema,
  normalizeArgentineWhatsapp,
  ScheduleConflictError,
} from "@acme/db";

import type { WhatsAppBudgetPort } from "../../lib/whatsapp-budget";
import type { WhatsAppBookingContext } from "../../lib/whatsapp-message-log";
import type { WaitlistHooks } from "../waitlist/waitlist.service";
import type { BookingData, BookingRepository } from "./booking.repository";
import { addDays, localDate, localMidnight } from "../../lib/calendar-day";
import { exclusionViolation } from "../../lib/pg-errors";
import { subtractRanges } from "../availability/domain";
import { reminderWindowLeft } from "../booking-reminder/booking-reminder.service";
import { visiblePhone } from "../demo/demo-phone";
import {
  depositState,
  lateDepositState,
  transitionDeposit,
} from "../deposit/deposit-transition";
import { NO_WAITLIST } from "../waitlist/waitlist.service";
import { createCancellationNotice } from "./cancellation-notice";
import { createProfessionalCancellationHook } from "./professional-cancellation";

export interface WhatsAppCancellationPort {
  /** True when Meta accepted it; false on a local dry run. */
  send(
    phone: string,
    notice: {
      name: string;
      date: string;
      time: string;
      reason: string;
      slug: string;
    },
    context?: WhatsAppBookingContext,
  ): Promise<boolean>;
}

export interface BookingServiceDeps {
  repository: BookingRepository;
  /** Injected so tests (and the hold-expiry rule) do not depend on the clock. */
  now?: () => Date;
  /** A cancelled appointment frees a slot; a booking closes an entry. */
  waitlist?: WaitlistHooks;
  whatsappCancellation?: WhatsAppCancellationPort;
  isDemoUser?: (clerkUserId: string | null) => boolean;
  /** The plan's monthly WhatsApp bucket the cancellation notice draws from. */
  whatsappBudget?: WhatsAppBudgetPort;
  log?: (message: string, error: unknown) => void;
}

export interface TimeRange {
  startsAt: Date;
  endsAt: Date;
}

const MS_PER_MIN = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MIN;
/** Lead time (startsAt - createdAt) that splits the no-show comparison. */
export const ATTENDANCE_LEAD_HOURS = 48;

// A phone-derived transport key must not undo the demo's phone mask.
const visibleClientKey = (
  client: { key: string; recordId: string; phone: string | null },
  clerkUserId?: string,
) =>
  visiblePhone(client.phone, clerkUserId) !== client.phone
    ? `demo:${client.recordId}`
    : client.key;

const notFound = (message: string) =>
  new TRPCError({ code: "NOT_FOUND", message });

const slotTaken = () =>
  new TRPCError({ code: "CONFLICT", message: "Ese horario ya está ocupado" });

const assertDuration = (minutes: number) => {
  const result = BookingDurationSchema.safeParse(minutes);
  if (!result.success)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: result.error.issues[0]?.message,
    });
};

type BookingRow = Omit<
  Awaited<ReturnType<BookingRepository["insertBooking"]>>,
  "overlapWarning"
>;

const storedCancellation = (
  booking: Pick<
    BookingRow,
    "id" | "cancellationReason" | "cancellationNoticeSentAt"
  >,
) => ({
  id: booking.id,
  status: "cancelled" as const,
  noticeSent: Boolean(booking.cancellationNoticeSentAt),
  reason: booking.cancellationReason,
});

/**
 * Sent (and how), on its way by push, or waiting for WhatsApp. A push device
 * with no hourly run left before the booking waits for WhatsApp too.
 */
const reminderState = (b: BookingRow, pushDue: boolean) => {
  if (b.reminderSentAt && b.reminderChannel)
    return {
      state: "sent" as const,
      channel: b.reminderChannel,
      sentAt: b.reminderSentAt,
    };
  if (pushDue) return { state: "push" as const };
  return { state: "pending" as const };
};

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

/**
 * Income of a set of appointments: a no-show is not expected, and what is
 * collected comes from the attended (`completed`) ones. Each appointment counts
 * at its booked price (older bookings fall back to the service's current one).
 */
const summarize = (rows: { status: string; price: number | null }[]) => {
  const expectedRows = rows.filter((r) => r.status !== "no_show");
  const sum = (list: typeof rows) =>
    list.reduce((total, r) => total + (r.price ?? 0), 0);
  return {
    clients: expectedRows.length,
    expected: sum(expectedRows),
    collected: sum(expectedRows.filter((r) => r.status === "completed")),
  };
};

/** The day's appointments: those that START on it (not one from the night before). */
const daySummary = (
  rows: { booking: BookingRow; service: { price: number } | null }[],
  from: Date,
) =>
  summarize(
    rows
      .filter(
        ({ booking }) =>
          booking.kind === "appointment" && booking.startsAt >= from,
      )
      .map(({ booking, service }) => ({
        status: booking.status,
        price: booking.price ?? service?.price ?? null,
      })),
  );

export const createBookingService = ({
  repository,
  now = () => new Date(),
  waitlist = NO_WAITLIST,
  whatsappCancellation,
  isDemoUser = () => false,
  whatsappBudget = () => Promise.resolve(true),
  log = (message, error) => console.error(message, error),
}: BookingServiceDeps) => {
  const onCancelled = createProfessionalCancellationHook(waitlist);
  const sendCancellationNotice = createCancellationNotice({
    repository,
    sender: whatsappCancellation,
    isDemoUser,
    whatsappBudget,
    log,
  });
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
      if (exclusionViolation(error) || error instanceof ScheduleConflictError)
        throw slotTaken();
      throw error;
    }
  };

  /** Everything the day view needs, for the local day `date` of the account zone. */
  const day = async (
    accountId: string,
    professionalId: string,
    date: string,
    clerkUserId?: string,
  ) => {
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");
    const current = now();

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
      repository.listBookings(accountId, professionalId, from, to, current),
    ]);

    const openRanges = weekly.flatMap((shift) =>
      subtractRanges(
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
      bookings: rows.map(({ booking, service, pushDevice }) => ({
        ...toBookingView(booking, service),
        clientPhone: visiblePhone(booking.clientPhone, clerkUserId),
        // So the barber knows whether to remind the client by WhatsApp.
        reminder: reminderState(
          booking,
          pushDevice !== null &&
            reminderWindowLeft(booking.startsAt, account.timezone, current),
        ),
      })),
      summary: daySummary(rows, from),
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
  ) => {
    return toBookingView(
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
  };

  const createAppointment = async (
    accountId: string,
    professionalId: string,
    clerkUserId: string,
    input: {
      serviceId: string;
      startsAt: Date;
      clientName: string;
      clientPhone?: string;
      historical?: boolean;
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
    assertDuration(service.durationMin);
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");

    const current = now();
    const endsAt = new Date(
      input.startsAt.getTime() + service.durationMin * MS_PER_MIN,
    );
    // Only a visit that already ended is history; one still in progress keeps
    // the overlap guard and stays cancellable.
    const historical = endsAt <= current;
    if (input.historical !== undefined && input.historical !== historical)
      throw new TRPCError({
        // Its own code: the card changes state only for this error.
        code: "UNPROCESSABLE_CONTENT",
        message: historical
          ? "El turno ya terminó. Revisá los datos y confirmá de nuevo."
          : "El turno todavía no terminó. Revisá los datos y confirmá de nuevo.",
      });
    const created = await insert(accountId, professionalId, {
      kind: "appointment",
      status: historical ? "completed" : "confirmed",
      ...(historical ? { attendanceMarkedAt: current } : {}),
      serviceId: service.id,
      price: service.price,
      startsAt: input.startsAt,
      endsAt,
      clientName: input.clientName,
      clientPhone: input.clientPhone,
      locationName: account.locationName,
      locationAddress: account.locationAddress,
      createdBy: clerkUserId,
    });
    if (!historical)
      await waitlist.onBooked(
        professionalId,
        input.clientPhone
          ? normalizeArgentineWhatsapp(input.clientPhone)
          : null,
      );
    return {
      ...toBookingView(created, {
        id: service.id,
        name: service.name,
        durationMin: service.durationMin,
      }),
      overlapWarning: created.overlapWarning,
    };
  };

  const refuseFinished = () =>
    new TRPCError({
      code: "BAD_REQUEST",
      message: "Este turno ya no se puede cancelar",
    });
  const refuseExpired = () =>
    new TRPCError({
      code: "BAD_REQUEST",
      message: "La reserva venció y ya no se puede cancelar.",
    });

  /** Cancelling a cancelled booking is a no-op; finished ones are refused. */
  const cancel = async (
    accountId: string,
    professionalId: string,
    id: string,
    reason?: string,
    clerkUserId?: string,
  ) => {
    const booking = await repository.findBooking(accountId, professionalId, id);
    if (!booking) throw notFound("Turno no encontrado");
    if (booking.status === "cancelled") return storedCancellation(booking);
    const at = now();
    if (
      booking.status === "expired" ||
      lateDepositState(booking, at) === "expired"
    )
      throw refuseExpired();
    if (booking.status === "completed" || booking.status === "no_show")
      throw refuseFinished();
    const cancellationReason = CancellationReasonSchema.parse(reason) ?? null;
    const cancelled = await repository.markCancelled(
      accountId,
      professionalId,
      id,
      at,
      cancellationReason,
    );
    if (cancelled) {
      const owner = { accountId, professionalId };
      const [, noticeSent] = await Promise.all([
        onCancelled(owner, booking),
        sendCancellationNotice(
          owner,
          cancelled,
          at,
          cancelled.cancellationReason,
          clerkUserId ?? null,
        ),
      ]);
      return { ...storedCancellation(cancelled), noticeSent };
    }
    // The guarded UPDATE lost a race: decide from what the row is now.
    const current = await repository.findBooking(accountId, professionalId, id);
    if (!current) throw notFound("Turno no encontrado");
    if (current.status === "cancelled") return storedCancellation(current);
    if (
      current.status === "expired" ||
      lateDepositState(current, now()) === "expired"
    )
      throw refuseExpired();
    throw refuseFinished();
  };

  const unmarkable = () =>
    new TRPCError({
      code: "BAD_REQUEST",
      message: "La asistencia de este turno no se puede marcar",
    });

  /** Came (`completed`) or not (`no_show`); can be corrected later. */
  const markAttendance = async (
    accountId: string,
    professionalId: string,
    id: string,
    status: "completed" | "no_show",
  ) => {
    const booking = await repository.findBooking(accountId, professionalId, id);
    if (!booking) throw notFound("Turno no encontrado");
    if (
      booking.kind !== "appointment" ||
      booking.status === "cancelled" ||
      booking.status === "expired" ||
      (booking.status === "pending_deposit" &&
        (status !== "no_show" ||
          booking.holdExpiresAt !== null ||
          transitionDeposit(depositState(booking), "no_show") !== "no_show"))
    )
      throw unmarkable();
    const current = now();
    if (booking.startsAt > current)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "El turno todavía no empezó",
      });
    const marked = await repository.markAttendance(
      accountId,
      professionalId,
      id,
      status,
      current,
    );
    // The guarded UPDATE lost a race (e.g. cancelled meanwhile).
    if (!marked) throw unmarkable();
    return {
      id: marked.id,
      status: marked.status,
      attendanceMarkedAt: marked.attendanceMarkedAt,
    };
  };

  /**
   * No-shows of the barber's appointments starting on the local days
   * [from, to), split by lead time. Rates count marked appointments only;
   * started ones still unmarked are reported apart.
   */
  const attendanceStats = async (
    accountId: string,
    professionalId: string,
    from: string,
    to: string,
  ) => {
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");
    const rows = await repository.listAttendance(
      accountId,
      professionalId,
      localMidnight(from, account.timezone),
      localMidnight(to, account.timezone),
    );
    const current = now();
    const bucket = () => ({ total: 0, noShow: 0 });
    const under = bucket();
    const over = bucket();
    let unmarked = 0;
    let lostAmount = 0;
    for (const row of rows) {
      if (row.status === "confirmed") {
        if (row.startsAt <= current) unmarked++;
        continue;
      }
      const lead = row.startsAt.getTime() - row.createdAt.getTime();
      const b = lead >= ATTENDANCE_LEAD_HOURS * MS_PER_HOUR ? over : under;
      b.total++;
      if (row.status === "no_show") {
        b.noShow++;
        lostAmount += row.price ?? 0;
      }
    }
    const withRate = (b: { total: number; noShow: number }) => ({
      ...b,
      rate: b.total === 0 ? null : b.noShow / b.total,
    });
    return {
      leadHours: ATTENDANCE_LEAD_HOURS,
      noShow: under.noShow + over.noShow,
      lostAmount,
      unmarked,
      underLead: withRate(under),
      overLead: withRate(over),
    };
  };

  /** Income of the local days [from, to) of the account zone (a week, a month). */
  const incomeSummary = async (
    accountId: string,
    professionalId: string,
    from: string,
    to: string,
  ) => {
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");
    const rows = await repository.listAttendance(
      accountId,
      professionalId,
      localMidnight(from, account.timezone),
      localMidnight(to, account.timezone),
    );
    return summarize(rows);
  };

  /**
   * What is left of today and tomorrow's appointments (account zone) the
   * barber reminds by WhatsApp: not reminded yet, however late it was booked,
   * and no push device or no hourly run left to push it.
   */
  const reminderList = async (
    accountId: string,
    professionalId: string,
    clerkUserId?: string,
  ) => {
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");
    const current = now();
    const afterTomorrow = addDays(localDate(current, account.timezone), 2);
    const rows = await repository.listReminderCandidates(
      accountId,
      professionalId,
      current,
      localMidnight(afterTomorrow, account.timezone),
      current,
    );
    return {
      timezone: account.timezone,
      reminders: rows
        .filter(
          (r) =>
            !r.hasPush ||
            !reminderWindowLeft(r.startsAt, account.timezone, current),
        )
        .map(({ createdAt: _createdAt, hasPush: _hasPush, ...r }) => ({
          ...r,
          clientPhone: visiblePhone(r.clientPhone, clerkUserId),
        })),
    };
  };

  /** Everyone who booked with the barber, newest first, in the account zone. */
  const clients = async (
    accountId: string,
    professionalId: string,
    clerkUserId?: string,
  ) => {
    const account = await repository.findAccount(accountId);
    if (!account) throw notFound("Cuenta no encontrada");
    return {
      timezone: account.timezone,
      clients: (await repository.listClients(accountId, professionalId)).map(
        (client) => ({
          key: visibleClientKey(client, clerkUserId),
          name: client.name,
          phone: visiblePhone(client.phone, clerkUserId),
          bookings: client.bookings,
          lastStartsAt: client.lastStartsAt,
        }),
      ),
    };
  };

  /** Internal client-record port; the canonical key never leaves the consumer service. */
  const findClientRecord = async (
    accountId: string,
    professionalId: string,
    key: string,
    clerkUserId?: string,
  ) => {
    const clients = await repository.listClients(accountId, professionalId);
    const client = clients.find(
      (c) => visibleClientKey(c, clerkUserId) === key,
    );
    if (!client) return null;
    const visits = await repository.listClientVisits(
      accountId,
      professionalId,
      client.key,
    );
    return {
      clientKey: client.key,
      name: client.name,
      phone: visiblePhone(client.phone, clerkUserId),
      // The existing history UI displays released holds with its cancelled label.
      visits: visits.map((visit) =>
        visit.status === "expired"
          ? { ...visit, status: "cancelled" as const }
          : visit,
      ),
    };
  };

  /** Records the barber's WhatsApp reminder; a repeat tap is a no-op. */
  const markReminderSent = async (
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const current = now();
    const claimed = await repository.markReminderSent(
      accountId,
      professionalId,
      id,
      current,
    );
    if (claimed) return claimed;
    const booking = await repository.findBooking(accountId, professionalId, id);
    if (booking?.kind !== "appointment") throw notFound("Turno no encontrado");
    if (!booking.reminderSentAt) {
      // A push device no hourly run will reach: the barber's WhatsApp counts.
      const account = await repository.findAccount(accountId);
      if (
        account &&
        !reminderWindowLeft(booking.startsAt, account.timezone, current)
      ) {
        const overPush = await repository.markReminderSent(
          accountId,
          professionalId,
          id,
          current,
          true,
        );
        if (overPush) return overPush;
      }
    }
    // Already reminded (push or a previous tap), or push still due.
    return {
      id: booking.id,
      reminderSentAt: booking.reminderSentAt,
      reminderChannel: booking.reminderChannel,
    };
  };

  return {
    day,
    incomeSummary,
    reminderList,
    markReminderSent,
    clients,
    findClientRecord,
    createBlock,
    createAppointment,
    cancel,
    markAttendance,
    attendanceStats,
  };
};
export type BookingService = ReturnType<typeof createBookingService>;
