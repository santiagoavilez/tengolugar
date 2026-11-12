import { TZDate } from "@date-fns/tz";

import type { TimeRange, WeeklyScheduleRow } from "./types";
import { subtractRanges } from "./ranges";

/** How far ahead the next opening is looked for. */
export const OPEN_STATUS_DAYS = 7;

export type OpenStatus =
  { open: true; closesAt: Date } | { open: false; opensAt: Date | null };

/**
 * Open right now (and until when), or the next opening within a week:
 * the weekly shifts on the account's wall clock minus the exceptions.
 */
export const openStatus = (input: {
  now: Date;
  timezone: string;
  weeklySchedule: WeeklyScheduleRow[];
  exceptions: TimeRange[];
}): OpenStatus => {
  const { now, timezone } = input;
  const today = new TZDate(now.getTime(), timezone);

  const ranges = Array.from({ length: OPEN_STATUS_DAYS + 1 }, (_, offset) => {
    const day = new TZDate(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + offset,
      timezone,
    );
    const at = (minute: number) =>
      new Date(
        new TZDate(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          0,
          minute,
          0,
          timezone,
        ).getTime(),
      );
    return input.weeklySchedule
      .filter((s) => s.dayOfWeek === day.getDay())
      .map((s) => ({ startsAt: at(s.startMinute), endsAt: at(s.endMinute) }));
  })
    .flat()
    .flatMap((range) => subtractRanges(range, input.exceptions))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    // Touching ranges (13:00 end, 13:00 start; midnight) are one opening.
    .reduce<TimeRange[]>((merged, r) => {
      const last = merged.at(-1);
      if (last && r.startsAt <= last.endsAt) {
        if (r.endsAt > last.endsAt) last.endsAt = r.endsAt;
        return merged;
      }
      return [...merged, { ...r }];
    }, []);

  const current = ranges.find((r) => r.startsAt <= now && now < r.endsAt);
  if (current) return { open: true, closesAt: current.endsAt };
  const limit = now.getTime() + OPEN_STATUS_DAYS * 24 * 60 * 60_000;
  const next = ranges.find(
    (r) => r.startsAt > now && r.startsAt.getTime() <= limit,
  );
  return { open: false, opensAt: next?.startsAt ?? null };
};
