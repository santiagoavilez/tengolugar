import type { Browser } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  readBooking,
  seedDeposit,
  seedDepositProof,
  seedOnboardedBarber,
  seedPublicPhoneProof,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { showWeekOf, slotName } from "./helpers/week-grid";
import { BASE_URL, requireE2EUserId } from "./test-config";

const SLUG = "e2e-manuel";

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
// Today in Buenos Aires (UTC-3, no DST): the barber's zone, not the runner's.
const todayBA = () =>
  new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/** A signed-in barber in their own browser context: the visitor stays anonymous. */
const barberPage = async (browser: Browser) => {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  await signInAsE2EUser(page);
  return { page, close: () => context.close() };
};

test("a visitor books with a deposit, the receipt reaches the agenda and the barber approves it", async ({
  page,
  browser,
}) => {
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  await seedWeeklySchedule(userId);
  await seedDeposit(userId, { amount: 2000, alias: "manuel.cortes" });
  await seedPublicPhoneProof(page, userId, "5492984111222");
  const date = addDays(todayBA(), 3);

  // The visitor books: the booking starts pending, with the transfer details.
  await page.goto(`/${SLUG}`, { waitUntil: "commit" });
  await expect(async () => {
    const sheet = page.getByRole("dialog", { name: "¿Cuándo venís?" });
    if (!(await sheet.isVisible()))
      await page.getByRole("radio", { name: /Corte/ }).click();
    await expect(sheet).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await showWeekOf(page, date);
  await page.getByRole("button", { name: slotName(date, "10:00") }).click();
  await page.getByRole("button", { name: /^Continuar/ }).click();
  await page.getByLabel("Tu nombre").fill("Juan");
  await page.getByLabel("Tu WhatsApp").fill("2984 111222");
  await page.getByRole("button", { name: "Confirmar turno" }).click();

  await expect(page.getByText("Seña pendiente").first()).toBeVisible();
  await expect(page.getByText("manuel.cortes")).toBeVisible();
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(
    page.getByLabel("Comprobante de la transferencia"),
  ).toBeVisible();
  const token = /\/reserva\/([A-Za-z0-9_-]{43})/.exec(page.url())?.[1];
  if (!token) throw new Error("no private-link token in the URL");

  // The receipt is stored as the upload stores it; the barber sees the card.
  const bookingId = await seedDepositProof(token);
  expect(await readBooking(bookingId)).toMatchObject({
    status: "pending_deposit",
  });
  const barber = await barberPage(browser);
  await barber.page.goto(`/agenda?fecha=${date}`, { waitUntil: "commit" });
  const card = barber.page.getByRole("region", { name: "Señas pendientes" });
  await expect(card.getByText("Nueva seña")).toBeVisible();
  await expect(card.getByText("Juan")).toBeVisible();

  // Approving confirms the booking and clears the card.
  await card.getByRole("button", { name: "Seña recibida" }).click();
  await expect(card).toHaveCount(0);
  expect(await readBooking(bookingId)).toMatchObject({ status: "confirmed" });
  await barber.close();
});
