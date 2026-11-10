import { toMinutes } from "./schedule-week";

// Exceptions are instants, but the barber thinks in the account's wall clock.
// Everything here takes the account IANA zone explicitly and never touches the
// browser's zone. Intl only: the web app has no date library.

export type ExceptionKind = "break" | "day_off" | "vacation";

export interface ExceptionInput {
  kind: ExceptionKind;
  /** "YYYY-MM-DD" (the first day for a vacation). */
  date: string;
  /** "YYYY-MM-DD", inclusive; vacations only. */
  endDate?: string;
  /** "HH:MM"; breaks only. */
  startTime?: string;
  endTime?: string;
  note?: string;
}

export interface ExceptionValue {
  kind: ExceptionKind;
  startsAt: Date;
  endsAt: Date;
  note: string | undefined;
}

export type BuildResult =
  { ok: true; value: ExceptionValue } | { ok: false; error: string };

export interface ExceptionLike {
  kind: ExceptionKind;
  startsAt: Date;
  endsAt: Date;
}

const partsIn = (instant: Date, timeZone: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    asUtcMs: Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    ),
  };
};

const offsetMs = (instant: Date, timeZone: string) =>
  partsIn(instant, timeZone).asUtcMs -
  Math.floor(instant.getTime() / 1000) * 1000;

/** The instant at which the wall clock of `timeZone` reads `date` `time`. */
export const zonedInstant = (
  date: string,
  time: string,
  timeZone: string,
): Date => {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const wall = Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1, h ?? 0, min ?? 0);
  // Re-check the offset at the candidate so a DST change near it still lands right.
  const first = wall - offsetMs(new Date(wall), timeZone);
  return new Date(wall - offsetMs(new Date(first), timeZone));
};

export const addDays = (date: string, days: number): string => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) + days))
    .toISOString()
    .slice(0, 10);
};

export const todayIn = (now: Date, timeZone: string): string =>
  partsIn(now, timeZone).date;

export const buildException = (
  input: ExceptionInput,
  timeZone: string,
): BuildResult => {
  const trimmed = input.note?.trim();
  const note = trimmed === "" ? undefined : trimmed;
  if (!input.date) return { ok: false, error: "Elegí una fecha" };

  if (input.kind === "break") {
    const start = toMinutes(input.startTime ?? "");
    const end = toMinutes(input.endTime ?? "");
    if (start === null || end === null)
      return { ok: false, error: "Completá la hora de inicio y de fin" };
    if (end <= start)
      return {
        ok: false,
        error: "La hora de fin tiene que ser posterior a la de inicio",
      };
    return {
      ok: true,
      value: {
        kind: "break",
        startsAt: zonedInstant(input.date, input.startTime ?? "", timeZone),
        endsAt: zonedInstant(input.date, input.endTime ?? "", timeZone),
        note,
      },
    };
  }

  const lastDay = input.kind === "vacation" ? input.endDate : input.date;
  if (!lastDay) return { ok: false, error: "Elegí la fecha de fin" };
  if (lastDay < input.date)
    return {
      ok: false,
      error: "La fecha de fin no puede ser anterior a la de inicio",
    };
  return {
    ok: true,
    value: {
      kind: input.kind,
      startsAt: zonedInstant(input.date, "00:00", timeZone),
      // The end date is inclusive: the exception ends when the next day starts.
      endsAt: zonedInstant(addDays(lastDay, 1), "00:00", timeZone),
      note,
    },
  };
};

const WEEKDAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];
const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
export const KIND_LABEL: Record<ExceptionKind, string> = {
  day_off: "Día libre",
  vacation: "Vacaciones",
  break: "Pausa",
};

export const dayMonth = (date: string) => {
  const [, m, d] = date.split("-").map(Number);
  return { day: d ?? 1, month: MONTHS[(m ?? 1) - 1] ?? "" };
};
export const longDate = (date: string) => {
  const { day, month } = dayMonth(date);
  const [y, m, d] = date.split("-").map(Number);
  const weekday =
    WEEKDAYS[new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay()];
  return `${weekday} ${day} de ${month}`;
};

/** "Vacaciones · 10 al 17 de enero", "Pausa · hoy 13:00–14:00", all in `timeZone`. */
export const formatException = (
  exception: ExceptionLike,
  timeZone: string,
  now: Date,
): string => {
  const start = partsIn(exception.startsAt, timeZone);
  const end = partsIn(exception.endsAt, timeZone);
  const label = KIND_LABEL[exception.kind];

  if (start.time === "00:00" && end.time === "00:00") {
    const last = addDays(end.date, -1);
    if (last <= start.date) return `${label} · ${longDate(start.date)}`;
    const from = dayMonth(start.date);
    const to = dayMonth(last);
    return from.month === to.month
      ? `${label} · ${from.day} al ${to.day} de ${to.month}`
      : `${label} · ${from.day} de ${from.month} al ${to.day} de ${to.month}`;
  }

  const when =
    start.date === todayIn(now, timeZone) ? "hoy" : longDate(start.date);
  return `${label} · ${when} ${start.time}–${end.time}`;
};

/** "HH:MM" of an instant on the wall clock of `timeZone`. */
export const timeOf = (instant: Date, timeZone: string): string =>
  partsIn(instant, timeZone).time;
