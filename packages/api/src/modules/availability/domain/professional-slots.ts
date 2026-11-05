import { TZDate } from "@date-fns/tz";

import type { ProfessionalAvailabilityInput, Slot, TimeRange } from "./types";
import { AvailabilityInputError } from "./errors";

const MS_PER_MIN = 60_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Half-open interval overlap: touching edges do not overlap. */
const overlaps = (a: TimeRange, b: TimeRange) =>
  a.startsAt < b.endsAt && b.startsAt < a.endsAt;

const parseDate = (date: string) => {
  const m = DATE_RE.exec(date);
  const [y, mo, d] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [];
  if (y === undefined || mo === undefined || d === undefined) {
    throw new AvailabilityInputError(
      `Invalid date "${date}", expected YYYY-MM-DD`,
    );
  }
  // Calendar arithmetic only (UTC), so the weekday does not depend on any zone.
  const utc = new Date(Date.UTC(y, mo - 1, d));
  if (utc.getUTCMonth() !== mo - 1 || utc.getUTCDate() !== d) {
    throw new AvailabilityInputError(`Invalid calendar date "${date}"`);
  }
  return { y, mo, d, dayOfWeek: utc.getUTCDay() };
};

const assertValid = (input: ProfessionalAvailabilityInput) => {
  if (!Number.isInteger(input.slotStepMin) || input.slotStepMin <= 0)
    throw new AvailabilityInputError("slotStepMin must be a positive integer");
  if (!Number.isInteger(input.durationMin) || input.durationMin <= 0)
    throw new AvailabilityInputError("durationMin must be a positive integer");
  if (input.minLeadMinutes < 0)
    throw new AvailabilityInputError("minLeadMinutes must not be negative");
  try {
    new Intl.DateTimeFormat("en", { timeZone: input.timezone });
  } catch {
    throw new AvailabilityInputError(`Unknown timezone "${input.timezone}"`);
  }
};

/**
 * Free slots of one barber on one local day, as absolute instants.
 *
 * Wall-clock rules (shifts, grid) live in `timezone`. A candidate whose wall
 * clock does not exist (DST gap) is skipped; a repeated wall-clock hour (DST
 * fall-back) is offered once, at its first occurrence. Output is sorted.
 */
export const computeProfessionalSlots = (
  input: ProfessionalAvailabilityInput,
): Slot[] => {
  assertValid(input);
  const { y, mo, d, dayOfWeek } = parseDate(input.date);

  // Wall clock minute-of-day -> instant, or null when that time does not exist.
  const at = (minute: number): Date | null => {
    const t = new TZDate(y, mo - 1, d, 0, minute, 0, input.timezone);
    const exists =
      minute >= 1440 || t.getHours() * 60 + t.getMinutes() === minute;
    return exists ? new Date(t.getTime()) : null;
  };

  const earliestStart = input.now.getTime() + input.minLeadMinutes * MS_PER_MIN;
  const blockers: TimeRange[] = [
    ...input.exceptions,
    ...input.bookings.filter(
      (b) =>
        b.status === "confirmed" ||
        (b.status === "pending_deposit" &&
          (b.holdExpiresAt === null || b.holdExpiresAt > input.now)),
    ),
  ];

  const slots: Slot[] = [];
  for (const shift of input.weeklySchedule) {
    if (shift.dayOfWeek !== dayOfWeek) continue;
    const shiftEnd = new TZDate(
      y,
      mo - 1,
      d,
      0,
      shift.endMinute,
      0,
      input.timezone,
    );
    const firstMinute =
      Math.ceil(shift.startMinute / input.slotStepMin) * input.slotStepMin;

    for (let m = firstMinute; m < shift.endMinute; m += input.slotStepMin) {
      const startsAt = at(m);
      if (!startsAt) continue;
      const endsAt = new Date(
        startsAt.getTime() + input.durationMin * MS_PER_MIN,
      );
      const slot = { startsAt, endsAt };
      if (endsAt.getTime() > shiftEnd.getTime()) break;
      if (startsAt.getTime() < earliestStart) continue;
      if (blockers.some((b) => overlaps(slot, b))) continue;
      slots.push(slot);
    }
  }
  return slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
};
