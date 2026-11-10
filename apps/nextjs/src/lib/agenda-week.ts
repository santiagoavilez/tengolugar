import type { Span } from "./agenda-day";
import { addDays, dayMonth } from "./schedule-exceptions";

// Pure logic of the week agenda: which days, how full each one is, and where
// the free gaps are. Instants come from `booking.day`, already in the account zone.

export const MS_PER_MIN = 60_000;
const minutes = (s: Span) =>
  (s.endsAt.getTime() - s.startsAt.getTime()) / MS_PER_MIN;

/** Monday to Sunday of the week that holds `date` ("YYYY-MM-DD"). */
export const weekDays = (date: string): string[] => {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  const monday = addDays(date, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};

/** "9 – 15 de noviembre", or "30 de noviembre – 6 de diciembre". */
export const weekTitle = (days: string[]): string => {
  const first = dayMonth(days[0] ?? "");
  const last = dayMonth(days[days.length - 1] ?? "");
  return first.month === last.month
    ? `${first.day} – ${last.day} de ${last.month}`
    : `${first.day} de ${first.month} – ${last.day} de ${last.month}`;
};

/** Sorted, with overlapping or touching spans joined. */
const merge = (spans: Span[]): Span[] =>
  [...spans]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .reduce<Span[]>((out, s) => {
      const last = out[out.length - 1];
      if (last && s.startsAt <= last.endsAt) {
        if (s.endsAt > last.endsAt) last.endsAt = s.endsAt;
      } else out.push({ startsAt: s.startsAt, endsAt: s.endsAt });
      return out;
    }, []);

/** Busy share of the working hours (bookings and blocks), 0-100; null when closed. */
export const occupancyPct = (open: Span[], busy: Span[]): number | null => {
  const openMin = open.reduce((sum, o) => sum + minutes(o), 0);
  if (openMin === 0) return null;
  const taken = merge(busy);
  let busyMin = 0;
  for (const o of open)
    for (const b of taken) {
      const from = Math.max(o.startsAt.getTime(), b.startsAt.getTime());
      const to = Math.min(o.endsAt.getTime(), b.endsAt.getTime());
      busyMin += Math.max(0, to - from) / MS_PER_MIN;
    }
  return Math.round((busyMin / openMin) * 100);
};

/**
 * Working time with nothing booked or blocked, from `from` on (the past is not
 * a gap), keeping only gaps of at least `minMin` minutes.
 */
export const freeGaps = (
  open: Span[],
  busy: Span[],
  from: Date,
  minMin: number,
): Span[] => {
  const taken = merge(busy);
  return open.flatMap((o) => {
    const gaps: Span[] = [];
    let cursor = o.startsAt > from ? o.startsAt : from;
    for (const b of taken) {
      if (b.endsAt <= cursor || b.startsAt >= o.endsAt) continue;
      if (b.startsAt > cursor)
        gaps.push({ startsAt: cursor, endsAt: b.startsAt });
      if (b.endsAt > cursor) cursor = b.endsAt;
    }
    if (cursor < o.endsAt) gaps.push({ startsAt: cursor, endsAt: o.endsAt });
    return gaps.filter((g) => minutes(g) >= minMin);
  });
};

/**
 * The first step boundary at or after `now`, counting steps from local
 * midnight (`dayStart`) like the slot grid does, not from the Unix epoch.
 */
export const nextStepAt = (
  now: Date,
  dayStart: Date,
  stepMin: number,
): Date => {
  const step = stepMin * MS_PER_MIN;
  const base = dayStart.getTime();
  return new Date(base + Math.ceil((now.getTime() - base) / step) * step);
};

/**
 * Start of a new item where the barber tapped a gap: the tapped minute of the
 * day rounded down to the step, kept inside the gap.
 */
export const gapStartAt = (
  gap: Span,
  dayStart: Date,
  tappedMin: number,
  stepMin: number,
): Date => {
  const base = dayStart.getTime();
  const step = stepMin * MS_PER_MIN;
  const tapped = base + Math.floor(tappedMin / stepMin) * step;
  const last = gap.endsAt.getTime() - step;
  return new Date(Math.max(gap.startsAt.getTime(), Math.min(tapped, last)));
};
