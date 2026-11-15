import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  seedOnboardedBarber,
  seedProfileDetails,
  seedPublicPhoneProof,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { BASE_URL, requireE2EUserId } from "./test-config";

const SLUG = "e2e-manuel";
const SIZE = { width: 390, height: 844 };

// Relative to today, never fixed: Buenos Aires (UTC-3, no DST) is the barber's zone.
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const todayBA = () =>
  new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const chipName = (date: string) =>
  `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${Number(date.slice(8))}`;

// The only service renders preselected: tap until the day and time sheet is up.
const openService = (page: Page) =>
  expect(async () => {
    const sheet = page.getByRole("dialog", { name: "¿Cuándo venís?" });
    if (!(await sheet.isVisible()))
      await page.getByRole("radio", { name: /Corte/ }).click();
    await expect(sheet).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

test.use({ viewport: SIZE });

test("public bookings and cancellations land in the barber's notification history", async ({
  page,
  browser,
}) => {
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  await seedWeeklySchedule(userId);
  await seedProfileDetails(userId, {
    whatsapp: "5492984123456",
    bio: "Cortes clásicos",
    locationName: "Barbería Centro",
    locationAddress: "Roca 123",
  });
  const date = addDays(todayBA(), 2);

  // The barber, signed in on their own phone, starts with nothing to read.
  const context = await browser.newContext({
    viewport: SIZE,
    baseURL: BASE_URL,
  });
  const barber = await context.newPage();
  await signInAsE2EUser(barber);
  await barber.goto("/agenda", { waitUntil: "commit" });
  await expect(
    barber.getByRole("link", { name: "Notificaciones", exact: true }),
  ).toBeVisible();

  // A visitor books from the public page.
  await seedPublicPhoneProof(page, userId, "5492984111222");
  await page.goto(`/${SLUG}`, { waitUntil: "commit" });
  await openService(page);
  await page.getByRole("button", { name: chipName(date) }).click();
  await page.getByRole("button", { name: "10:00" }).click();
  await page.getByRole("button", { name: /^Continuar/ }).click();
  await page.getByLabel("Tu nombre").fill("Juan");
  await page.getByLabel("Tu WhatsApp").fill("2984 111222");
  await page.getByRole("button", { name: "Confirmar turno" }).click();
  await expect(page.getByText("¡Listo, Juan!")).toBeVisible();

  // The bell counts it; the history shows it unread; a tap opens that day.
  await barber.reload({ waitUntil: "commit" });
  const bell = barber.getByRole("link", { name: "Notificaciones, 1 sin leer" });
  await expect(bell).toBeVisible();
  await bell.click();
  await expect(
    barber.getByRole("heading", { name: "Notificaciones" }),
  ).toBeVisible();
  await barber.getByRole("button", { name: /Nuevo turno, sin leer/ }).click();
  await expect(barber).toHaveURL(`${BASE_URL}/agenda?fecha=${date}`);
  await expect(
    barber.getByRole("link", { name: "Notificaciones", exact: true }),
  ).toBeVisible();

  // The visitor cancels from their private link: a new unread notice.
  await page.getByRole("link", { name: "Ver o cancelar mi turno" }).click();
  await page.getByRole("button", { name: "Cancelar turno" }).click();
  await page.getByRole("button", { name: "Sí, cancelar" }).click();
  await expect(page.getByText(/cancelado/i).first()).toBeVisible();

  await barber.goto("/agenda/notificaciones", { waitUntil: "commit" });
  await expect(
    barber.getByRole("button", { name: /Turno cancelado, sin leer/ }),
  ).toBeVisible();
  // The booking notice stays, already read.
  await expect(
    barber.getByRole("button", { name: /^Nuevo turno\. Juan/ }),
  ).toBeVisible();

  await barber
    .getByRole("button", { name: "Marcar todas como leídas" })
    .click();
  await expect(
    barber.getByRole("button", { name: /^Turno cancelado\. Juan/ }),
  ).toBeVisible();
  await expect(
    barber.getByRole("link", { name: "Notificaciones", exact: true }),
  ).toBeVisible();

  await context.close();
});
