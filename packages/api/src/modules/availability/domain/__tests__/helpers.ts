import type { ProfessionalAvailabilityInput } from "../types";

export const BUENOS_AIRES = "America/Argentina/Buenos_Aires";

/** Local Monday in Buenos Aires (UTC-3, no DST). */
export const MONDAY = "2026-11-09";
export const MONDAY_DOW = 1;

/** Minutes since local midnight for "HH:MM". */
export const hm = (time: string): number => {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Buenos Aires wall clock on `MONDAY` to an absolute instant (UTC-3). */
export const baAt = (time: string, date = MONDAY): Date =>
  new Date(`${date}T${time}:00-03:00`);

export const iso = (d: Date): string => d.toISOString();

/** Builds an input with a 09:00-18:00 Monday shift unless overridden. */
export const buildInput = (
  overrides: Partial<ProfessionalAvailabilityInput> = {},
): ProfessionalAvailabilityInput => ({
  date: MONDAY,
  timezone: BUENOS_AIRES,
  slotStepMin: 30,
  durationMin: 30,
  minLeadMinutes: 0,
  now: baAt("00:00", "2026-11-08"),
  weeklySchedule: [
    { dayOfWeek: MONDAY_DOW, startMinute: hm("09:00"), endMinute: hm("18:00") },
  ],
  exceptions: [],
  bookings: [],
  ...overrides,
});

/** Array element or a failing assertion (keeps tests free of `!`). */
export const nth = <T>(items: T[], index: number): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`No element at index ${index}`);
  return item;
};
