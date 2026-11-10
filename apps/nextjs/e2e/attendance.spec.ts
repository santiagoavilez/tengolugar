import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  readBooking,
  seedAppointment,
  seedOnboardedBarber,
  seedService,
} from "./helpers/db";
import { requireE2EUserId } from "./test-config";

const HOUR = 3_600_000;
const HALF_HOUR = HOUR / 2;

test.use({ viewport: { width: 390, height: 844 } });

test("the barber marks a past appointment from the phone and sees the month's no-shows", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  // Two hours ago, booked three days before (the ">= 48 h" bucket). Only
  // within two hours of a month start would it fall in the previous month.
  const start = Math.floor((Date.now() - 2 * HOUR) / HALF_HOUR) * HALF_HOUR;
  const id = await seedAppointment(userId, {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + HALF_HOUR).toISOString(),
    createdAt: new Date(start - 72 * HOUR).toISOString(),
    clientName: "Ana",
  });
  // Buenos Aires is UTC-3 without DST.
  const localDate = new Date(start - 3 * HOUR).toISOString().slice(0, 10);
  await signInAsE2EUser(page);

  await page.goto(`/agenda?fecha=${localDate}`, { waitUntil: "commit" });
  const card = page.getByRole("button", { name: /Ana/ });
  await expect(
    card.getByRole("img", { name: "Falta marcar asistencia" }),
  ).toBeVisible();

  await card.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Sin marcar")).toBeVisible();
  await dialog.getByRole("button", { name: "No vino" }).click();
  await expect(page.getByText("Asistencia guardada")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "No vino" })).toBeDisabled();
  expect(await readBooking(id)).toMatchObject({
    status: "no_show",
    attendance_marked_at: expect.any(Date),
  });

  await page.keyboard.press("Escape");
  // The month card lives in Clientes, not on the agenda.
  const summary = page.getByRole("region", { name: "Ausentes del mes" });
  await expect(summary).toHaveCount(0);

  // It counts the no-show, with the lost price.
  await page.getByRole("link", { name: "Clientes", exact: true }).click();
  await expect(page).toHaveURL(/\/agenda\/clientes$/);
  await expect(summary).toContainText("Este mes: 1 ausente =");
  await expect(summary).toContainText("8.000 perdidos");
  await expect(summary).toContainText("1 de 1 no vinieron (100%)");
  await expect(
    card.getByRole("img", { name: "Falta marcar asistencia" }),
  ).toHaveCount(0);

  // Correctable: it came after all.
  await page.goto(`/agenda?fecha=${localDate}`, { waitUntil: "commit" });
  await card.click();
  await dialog.getByRole("button", { name: "Vino", exact: true }).click();
  // Both buttons are disabled while saving: wait for the stored state.
  await expect
    .poll(async () => (await readBooking(id))?.status)
    .toBe("completed");
  await expect(
    dialog.getByRole("button", { name: "Vino", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await page.goto("/agenda/clientes", { waitUntil: "commit" });
  await expect(summary).toContainText("Este mes: 0 ausentes =");
  await expect(summary).toContainText("0 de 1 no vinieron (0%)");

  expect(problems).toEqual([]);
});
