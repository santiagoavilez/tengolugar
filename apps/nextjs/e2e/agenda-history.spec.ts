import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  seedBreak,
  seedOnboardedBarber,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { requireE2EUserId } from "./test-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, "screenshots");

const shot = async (page: Page, testInfo: TestInfo, step: string) => {
  await page.waitForTimeout(500);
  const body = await page.screenshot({
    path: path.join(SHOTS, `agenda-history-${step}.png`),
    fullPage: true,
  });
  await testInfo.attach(step, { body, contentType: "image/png" });
};

// "YYYY-MM-DD" of a Monday `weeks` weeks from this one (Buenos Aires is UTC-3,
// no DST), so the data never depends on today's weekday.
const monday = (weeks: number) => {
  const now = new Date(Date.now() - 3 * 3_600_000);
  const toMonday = (8 - now.getUTCDay()) % 7 || 7;
  return new Date(now.getTime() + (toMonday + 7 * (weeks - 1)) * 86_400_000)
    .toISOString()
    .slice(0, 10);
};

const guardErrors = (page: Page) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
};

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  await seedWeeklySchedule(userId);
  await signInAsE2EUser(page);
});

const addAppointment = async (page: Page, time: string, client: string) => {
  await page
    .getByRole("button", { name: /^Agregar a las / })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Hora de inicio").fill(time);
  await dialog.getByLabel("Nombre del cliente").fill(client);
  await dialog.getByRole("button", { name: "Guardar turno" }).click();
};

test("records a past visit, warning without blocking on an overlap", async ({
  page,
}, testInfo) => {
  const problems = guardErrors(page);
  const pastDay = monday(-2);

  await page.goto(`/agenda?fecha=${pastDay}`, { waitUntil: "commit" });
  await expect(page.getByText("Lunes", { exact: false }).first()).toBeVisible();
  await addAppointment(page, "10:00", "Juan");
  await expect(page.getByText("Turno cargado").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Juan/ })).toContainText(
    "10:00–10:30",
  );
  await shot(page, testInfo, "1-past-visit");

  // Another client at the same past time is saved, with a warning.
  await addAppointment(page, "10:00", "Pedro");
  await expect(
    page.getByText(
      "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Pedro/ })).toBeVisible();
  await shot(page, testInfo, "2-overlap-warning");

  expect(problems, problems.join("\n")).toEqual([]);
});

test("lets the barber add an appointment over their own break", async ({
  page,
}, testInfo) => {
  const problems = guardErrors(page);
  const day = monday(1);
  // 15:00-17:00 Buenos Aires.
  await seedBreak(requireE2EUserId(), {
    startsAt: `${day}T18:00:00Z`,
    endsAt: `${day}T20:00:00Z`,
  });

  await page.goto(`/agenda?fecha=${day}`, { waitUntil: "commit" });
  await expect(page.getByText("Lunes", { exact: false }).first()).toBeVisible();
  await addAppointment(page, "15:30", "Ana");
  await expect(page.getByText("Turno cargado").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Ana/ })).toContainText(
    "15:30–16:00",
  );
  await shot(page, testInfo, "3-over-own-break");

  expect(problems, problems.join("\n")).toEqual([]);
});
