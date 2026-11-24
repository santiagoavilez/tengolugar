import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

// The public page's week grid (`[slug]/_components/week-grid.tsx`). Dates are
// Buenos Aires days (UTC-3, no DST), relative to today, never fixed.

const DAY_MS = 86_400_000;
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const dayIndex = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const mondayOf = (date: string) =>
  new Date(
    Date.parse(`${date}T00:00:00Z`) - ((dayIndex(date) + 6) % 7) * DAY_MS,
  )
    .toISOString()
    .slice(0, 10);
const todayBA = () =>
  new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/** Accessible name of a free time: "Hoy 10:00", "Mañana 10:00" or "jue 12 10:00". */
export const slotName = (date: string, hhmm: string) => {
  const today = todayBA();
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      DAY_MS,
  );
  const label =
    days === 0
      ? "Hoy"
      : days === 1
        ? "Mañana"
        : `${WEEKDAYS[dayIndex(date)]} ${Number(date.slice(8))}`;
  return `${label} ${hhmm}`;
};

/** The grid column of `date` ("Mar 10"). */
export const dayColumn = (page: Page, date: string) => {
  const weekday = WEEKDAYS[dayIndex(date)] ?? "";
  const name = `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${Number(date.slice(8))}`;
  return page.getByRole("listitem", { name, exact: true });
};

/** Moves the open grid forward until it shows the week of `date`. */
export const showWeekOf = async (page: Page, date: string) => {
  const weeks = Math.round(
    (Date.parse(`${mondayOf(date)}T00:00:00Z`) -
      Date.parse(`${mondayOf(todayBA())}T00:00:00Z`)) /
      (7 * DAY_MS),
  );
  for (let i = 0; i < weeks; i++)
    await page.getByRole("button", { name: "Semana siguiente" }).click();
  await expect(dayColumn(page, date)).toBeVisible();
};
