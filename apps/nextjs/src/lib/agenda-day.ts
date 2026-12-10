import { normalizedWhatsappUrl } from "./public-booking-links";
import {
  addDays,
  longDate,
  timeOf,
  todayIn,
  zonedInstant,
} from "./schedule-exceptions";

// Pure layout and label logic of the day agenda. Everything takes the account
// IANA zone explicitly; the timeline axis is real elapsed minutes since the
// local midnight, so a DST day is simply a 23 h or 25 h axis.

export const PX_PER_MIN = 1.5;
/** A 15-minute item stays tall enough to read and tap. */
export const MIN_ITEM_PX = 28;
const DEFAULT_OPEN_MIN = 8 * 60;
const DEFAULT_CLOSE_MIN = 21 * 60;
const PAD_MIN = 60;
const MS_PER_MIN = 60_000;

export interface Span {
  startsAt: Date;
  endsAt: Date;
}
/** Minutes since the local midnight of the shown day. */
export interface DayWindow {
  startMin: number;
  endMin: number;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The `?fecha=` value when it is a real calendar day, else today. */
export const parseDateParam = (
  raw: string | null | undefined,
  today: string,
): string => {
  const m = DATE.exec(raw ?? "");
  if (!raw || !m) return today;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = new Date(Date.UTC(y, mo - 1, d));
  return utc.getUTCMonth() === mo - 1 && utc.getUTCDate() === d ? raw : today;
};

/** "Hoy · jueves 5 de noviembre" or "Lunes 9 de noviembre". */
export const formatDayTitle = (date: string, today: string): string => {
  const long = longDate(date);
  return date === today
    ? `Hoy · ${long}`
    : `${long.charAt(0).toUpperCase()}${long.slice(1)}`;
};

// The first instant of the local day. A DST gap at midnight (Santiago spring
// forward) has no 00:00: zonedInstant lands on the previous day, so step
// forward until the wall-clock date is the one asked for.
const dayStartOf = (date: string, timeZone: string): Date => {
  let at = zonedInstant(date, "00:00", timeZone);
  while (todayIn(at, timeZone) < date)
    at = new Date(at.getTime() + 15 * MS_PER_MIN);
  return at;
};

export const dayBounds = (date: string, timeZone: string) => ({
  start: dayStartOf(date, timeZone),
  end: dayStartOf(addDays(date, 1), timeZone),
});

const minutesFrom = (dayStart: Date, instant: Date) =>
  (instant.getTime() - dayStart.getTime()) / MS_PER_MIN;

/**
 * Visible rows: one hour before the first opening to one hour after the last
 * close (08:00-21:00 on a closed day), widened to show any booking, rounded
 * outwards to whole hours and clamped to the day.
 */
export const computeWindow = (
  open: Span[],
  bookings: Span[],
  dayStart: Date,
  dayEnd: Date,
): DayWindow => {
  const startOf = (s: Span) => minutesFrom(dayStart, s.startsAt);
  const endOf = (s: Span) => minutesFrom(dayStart, s.endsAt);
  const opens = open.length
    ? [
        Math.min(...open.map(startOf)) - PAD_MIN,
        Math.max(...open.map(endOf)) + PAD_MIN,
      ]
    : [DEFAULT_OPEN_MIN, DEFAULT_CLOSE_MIN];
  const lo = Math.min(opens[0] ?? 0, ...bookings.map(startOf));
  const hi = Math.max(opens[1] ?? 0, ...bookings.map(endOf));
  const total = minutesFrom(dayStart, dayEnd);
  return {
    startMin: Math.max(0, Math.floor(lo / 60) * 60),
    endMin: Math.min(total, Math.ceil(hi / 60) * 60),
  };
};

/** True when any part of the span falls inside the visible rows. */
export const intersectsWindow = (
  span: Span,
  dayStart: Date,
  window: DayWindow,
): boolean =>
  minutesFrom(dayStart, span.endsAt) > window.startMin &&
  minutesFrom(dayStart, span.startsAt) < window.endMin;

/** Pixel box of a span inside the window; clipped, never shorter than MIN_ITEM_PX. */
export const spanLayout = (span: Span, dayStart: Date, window: DayWindow) => {
  const from = Math.max(minutesFrom(dayStart, span.startsAt), window.startMin);
  const to = Math.min(minutesFrom(dayStart, span.endsAt), window.endMin);
  return {
    top: (from - window.startMin) * PX_PER_MIN,
    height: Math.max((to - from) * PX_PER_MIN, MIN_ITEM_PX),
  };
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Whole wall-clock hours inside the window; an hour skipped by DST is left out. */
export const hourMarks = (
  date: string,
  timeZone: string,
  dayStart: Date,
  window: DayWindow,
): { top: number; label: string }[] =>
  Array.from({ length: 24 }, (_, h) => `${pad(h)}:00`).flatMap((label) => {
    const at = zonedInstant(date, label, timeZone);
    const min = minutesFrom(dayStart, at);
    const exists = timeOf(at, timeZone) === label;
    return exists && min >= window.startMin && min < window.endMin
      ? [{ top: (min - window.startMin) * PX_PER_MIN, label }]
      : [];
  });

/** One tappable slot per step, on a grid aligned to the local midnight. */
export const slotTimes = (
  dayStart: Date,
  window: DayWindow,
  stepMin: number,
  timeZone: string,
): { at: Date; label: string; top: number; height: number }[] => {
  const slots = [];
  for (
    let min = Math.ceil(window.startMin / stepMin) * stepMin;
    min < window.endMin;
    min += stepMin
  ) {
    const at = new Date(dayStart.getTime() + min * MS_PER_MIN);
    slots.push({
      at,
      label: timeOf(at, timeZone),
      top: (min - window.startMin) * PX_PER_MIN,
      height: stepMin * PX_PER_MIN,
    });
  }
  return slots;
};

/** Pixel offset of "now" in the window, or null when it is not on the shown day/rows. */
export const nowOffsetPx = (
  now: Date,
  dayStart: Date,
  dayEnd: Date,
  window: DayWindow,
): number | null => {
  if (now < dayStart || now >= dayEnd) return null;
  const min = minutesFrom(dayStart, now);
  return min >= window.startMin && min <= window.endMin
    ? (min - window.startMin) * PX_PER_MIN
    : null;
};

/** True unless the range fits inside ONE open range (touching a close is fine). */
export const isOutsideOpenHours = (range: Span, open: Span[]): boolean =>
  !open.some((o) => range.startsAt >= o.startsAt && range.endsAt <= o.endsAt);

export type BlockChoice = "30" | "60" | "120" | "rest";
export const BLOCK_CHOICES: { id: BlockChoice; label: string }[] = [
  { id: "30", label: "30 min" },
  { id: "60", label: "1 h" },
  { id: "120", label: "2 h" },
  { id: "rest", label: "Resto del día" },
];

export const blockEnd = (
  start: Date,
  choice: BlockChoice,
  dayEnd: Date,
): Date =>
  choice === "rest"
    ? dayEnd
    : new Date(start.getTime() + Number(choice) * MS_PER_MIN);

/** "10:00–10:45" in the account zone. */
export const formatRange = (
  startsAt: Date,
  endsAt: Date,
  timeZone: string,
): string => `${timeOf(startsAt, timeZone)}–${timeOf(endsAt, timeZone)}`;

/** `wa.me` link from whatever the barber typed, with an optional prefilled text; null when there are no digits. */
export const whatsappUrl = (
  phone: string | null | undefined,
  text?: string,
): string | null => {
  // Must match DEMO_PHONE_MASK_CHAR in packages/api/src/modules/demo/demo-phone.ts.
  if (phone?.includes("•")) return null;
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (!digits) return null;
  return text
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${digits}`;
};

/**
 * Reminder the barber sends from their own WhatsApp. Says "mañana" only when
 * the appointment really is tomorrow (it can be sent from the details any day).
 */
export const reminderMessage = (args: {
  clientName: string | null;
  serviceName: string;
  professionalName: string;
  startsAt: Date;
  timeZone: string;
  now: Date;
}): string => {
  const date = todayIn(args.startsAt, args.timeZone);
  const today = todayIn(args.now, args.timeZone);
  const word =
    date === today ? "hoy" : date === addDays(today, 1) ? "mañana" : "el";
  const day = `${word} ${longDate(date)}`;
  const time = timeOf(args.startsAt, args.timeZone);
  const hello = args.clientName ? `Hola ${args.clientName}` : "Hola";
  return `${hello}, te recuerdo tu turno de ${args.serviceName} ${day} a las ${time}${args.professionalName ? ` con ${args.professionalName}` : ""}. ¿Confirmás? Respondé SÍ o NO PUEDO.`;
};

export const cancellationWhatsappUrl = (args: {
  phone: string | null;
  clientName: string | null;
  professionalName: string;
  startsAt: Date;
  timeZone: string;
  reason?: string;
  bookingLink?: string;
}): string | null => {
  const date = longDate(todayIn(args.startsAt, args.timeZone));
  const time = timeOf(args.startsAt, args.timeZone);
  const hello = args.clientName ? `Hola ${args.clientName}` : "Hola";
  const by = args.professionalName ? ` con ${args.professionalName}` : "";
  const reason = args.reason ? ` Motivo: ${args.reason}` : "";
  const rebook = args.bookingLink
    ? `\nPara reservar otro turno: ${args.bookingLink}`
    : "";
  // Strip the domestic mobile prefix only when the area code is delimited.
  const phone = args.phone?.replace(/^\s*\(?0([1-9]\d{1,3})\)?[\s.-]+15/, "$1");
  return normalizedWhatsappUrl(
    phone ?? null,
    `${hello}, se canceló tu turno${by} del ${date} a las ${time}.${reason}${rebook}`,
  );
};

/**
 * Waitlist notice the barber sends from their own WhatsApp: the freed day and
 * time, and the public link that opens the booking on that slot.
 */
export const waitlistMessage = (args: {
  clientName: string;
  professionalName: string;
  startsAt: Date;
  timeZone: string;
  bookingLink: string;
}): string => {
  const day = longDate(todayIn(args.startsAt, args.timeZone));
  const time = timeOf(args.startsAt, args.timeZone);
  const by = args.professionalName ? ` con ${args.professionalName}` : "";
  return `Hola ${args.clientName}, se liberó un turno el ${day} a las ${time}${by}. Si te sirve, reservalo acá: ${args.bookingLink}`;
};
