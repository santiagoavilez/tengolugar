import { TZDate } from "@date-fns/tz";

// Calendar days are "YYYY-MM-DD" strings on the wall clock of an account zone.

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of an instant on the wall clock of `timeZone`. */
export const localDate = (instant: Date, timeZone: string) => {
  const t = new TZDate(instant.getTime(), timeZone);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
};

export const addDays = (date: string, days: number) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** Local midnight of the calendar day `date` in `timeZone`, as an instant. */
export const localMidnight = (date: string, timeZone: string) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(new TZDate(y, m - 1, d, 0, 0, 0, timeZone).getTime());
};

/** The copilot's spend limits and the admin's copilot figures use this calendar, whatever the account's zone. */
export const BILLING_TIMEZONE = "America/Argentina/Buenos_Aires";

/** [from, to) of the calendar month holding `instant` in `timeZone`. */
export const monthWindow = (instant: Date, timeZone: string) => {
  const today = localDate(instant, timeZone);
  const [y = 0, m = 1] = today.split("-").map(Number);
  const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return [
    localMidnight(`${today.slice(0, 8)}01`, timeZone),
    localMidnight(nextMonth, timeZone),
  ] as const;
};
