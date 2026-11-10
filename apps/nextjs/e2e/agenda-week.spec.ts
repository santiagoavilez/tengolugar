import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  seedBlock,
  seedOnboardedBarber,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { requireE2EUserId } from "./test-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, "screenshots");

// "YYYY-MM-DD" of the next Monday after today (Buenos Aires is UTC-3, no DST),
// so the data never depends on the real clock or on today's weekday.
const nextMonday = () => {
  const now = new Date(Date.now() - 3 * 3_600_000);
  const toMonday = (8 - now.getUTCDay()) % 7 || 7;
  return new Date(now.getTime() + toMonday * 86_400_000)
    .toISOString()
    .slice(0, 10);
};

test.use({ viewport: { width: 390, height: 844 } });

test("week agenda: occupancy per day, and a gap filled from the week", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const monday = nextMonday();
  const dayNumber = Number(monday.slice(8));

  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  // Every day 09:00-13:00 and 16:00-20:00 (8 h).
  await seedWeeklySchedule(userId);
  // The whole Monday morning blocked: 4 h of 8 = 50%.
  await seedBlock(userId, {
    startsAt: `${monday}T12:00:00Z`,
    endsAt: `${monday}T16:00:00Z`,
    note: "Trámite",
  });
  await signInAsE2EUser(page);

  // The switch opens the week that holds the date.
  await page.goto(`/agenda?fecha=${monday}`, { waitUntil: "commit" });
  await page.getByRole("link", { name: "Semana" }).click();
  await expect(page).toHaveURL(`/agenda?vista=semana&fecha=${monday}`);

  const mondayLink = page.getByRole("link", {
    name: new RegExp(`^lunes ${dayNumber} de \\w+, 50% ocupado$`),
  });
  await expect(mondayLink).toBeVisible();
  await expect(page.getByTestId(`week-day-${monday}`)).not.toContainText(
    "Trámite",
  );
  await page.screenshot({ path: path.join(SHOTS, "agenda-week-1.png") });

  // A walk-in on Monday afternoon: tap the middle of the 16:00-20:00 gap.
  await page
    .getByRole("button", {
      name: new RegExp(`^Libre el lunes ${dayNumber} de \\w+, 16:00–20:00$`),
    })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Hora de inicio")).toHaveValue("18:00");
  await dialog.getByLabel("Nombre del cliente").fill("Ana");
  await dialog.getByRole("button", { name: "Guardar turno" }).click();
  await expect(dialog).toBeHidden();

  // 4.5 h of 8 busy now; the afternoon gap is split around the new booking.
  await expect(
    page.getByRole("link", {
      name: new RegExp(`^lunes ${dayNumber} de \\w+, 56% ocupado$`),
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /16:00–18:00$/ }).first(),
  ).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, "agenda-week-2.png") });

  // The new booking opens its details sheet right from the week.
  await page
    .getByRole("button", {
      name: new RegExp(
        `^Turno de Ana el lunes ${dayNumber} de \\w+, 18:00–18:30$`,
      ),
    })
    .click();
  await expect(dialog).toContainText("18:00–18:30");
  await expect(
    dialog.getByRole("button", { name: "Cancelar turno" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // The day header opens the day view with the detail.
  await page
    .getByRole("link", { name: new RegExp(`^lunes ${dayNumber} de`) })
    .click();
  await expect(page).toHaveURL(`/agenda?fecha=${monday}`);
  await expect(page.getByRole("button", { name: /Ana/ })).toContainText(
    "18:00–18:30",
  );

  expect(problems).toEqual([]);
});
