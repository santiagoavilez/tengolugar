import type { Browser } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import { PHOTO } from "./helpers/cloudinary";
import {
  readBooking,
  resetBookingRateLimit,
  seedDeposit,
  seedDepositHold,
  seedDepositProof,
  seedNearTermSchedule,
  seedOnboardedBarber,
  seedProfileDetails,
  seedPublicPhoneProof,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { showWeekOf, slotName } from "./helpers/week-grid";
import { BASE_URL, E2E_CRON_SECRET, requireE2EUserId } from "./test-config";

const SLUG = "e2e-manuel";

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
// Today in Buenos Aires (UTC-3, no DST): the barber's zone, not the runner's.
const todayBA = () =>
  new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const localTime = (date: Date) =>
  new Date(date.getTime() - 3 * 3_600_000).toISOString();

/** A signed-in barber in their own browser context: the visitor stays anonymous. */
const barberPage = async (browser: Browser) => {
  const context = await browser.newContext({ baseURL: BASE_URL });
  // Seeded receipts are not in Cloudinary: serve the card a real image so it
  // loads, which is what unlocks "Seña recibida" and "Rechazar comprobante".
  await context.route(
    /\/api\/deposit-proof\/[0-9a-f-]{36}\?revision=/,
    (route) => route.fulfill({ path: PHOTO, contentType: "image/png" }),
  );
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

test("a deposit slot less than ten minutes away offers manual WhatsApp instead", async ({
  page,
}) => {
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 5, price: 8000 });
  await seedDeposit(userId, { amount: 2000, alias: "manuel.cortes" });
  await seedProfileDetails(userId, {
    whatsapp: "5492984123456",
    bio: "",
    locationName: "Local Centro",
    locationAddress: "Calle 123",
  });
  await seedPublicPhoneProof(page, userId, "5492984111222");
  await resetBookingRateLimit();
  // Align to the five-minute grid, with at least four minutes to finish the UI.
  const nextGridSlot = Math.ceil((Date.now() + 240_000) / 300_000) * 300_000;
  const near = localTime(new Date(nextGridSlot));
  const date = near.slice(0, 10);
  const time = near.slice(11, 16);
  const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  await seedNearTermSchedule(userId, date, minute);
  await page.goto(`/${SLUG}`, { waitUntil: "commit" });
  const sheet = page.getByRole("dialog", { name: "¿Cuándo venís?" });
  await expect(async () => {
    if (!(await sheet.isVisible()))
      await page.getByRole("radio", { name: /Corte/ }).click();
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await showWeekOf(page, date);
  await page.getByRole("button", { name: slotName(date, time) }).click();
  await page.getByRole("button", { name: /^Continuar/ }).click();
  await page.getByLabel("Tu nombre").fill("Ana");
  await page.getByLabel("Tu WhatsApp").fill("2984 111222");
  await page.getByRole("button", { name: "Confirmar turno" }).click();
  await expect(
    page.getByText(
      "Este turno es muy pronto para reservar online, escribile directamente a Local Centro",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Escribir por WhatsApp" }),
  ).toHaveAttribute("href", "https://wa.me/5492984123456");
});

test("an elapsed hold appears expired before cron and a seeded late receipt is visible on both sides", async ({
  page,
  request,
  browser,
}) => {
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 5, price: 8000 });
  const now = Date.now();
  // On the five-minute grid, so the freed slot is listed on the public page.
  const startsAt = new Date(Math.ceil((now + 3_600_000) / 300_000) * 300_000);
  const slotLocal = localTime(startsAt);
  const slotDate = slotLocal.slice(0, 10);
  const slotTime = slotLocal.slice(11, 16);
  await seedNearTermSchedule(
    userId,
    slotDate,
    Number(slotTime.slice(0, 2)) * 60 + Number(slotTime.slice(3)),
  );
  const hold = await seedDepositHold(
    userId,
    startsAt,
    new Date(now - 60_000),
    "Ana tarde",
  );
  await page.goto(`/reserva/${hold.token}`, { waitUntil: "commit" });
  await expect(
    page.getByText(/Se liberó tu reserva porque no recibimos la seña/),
  ).toBeVisible();
  await expect(
    page.getByLabel("Comprobante de la transferencia"),
  ).toBeVisible();
  expect(await readBooking(hold.id)).toMatchObject({
    status: "pending_deposit",
  });
  // Before the cron runs, the elapsed hold already frees its slot publicly.
  await page.goto(`/${SLUG}`, { waitUntil: "commit" });
  const sheet = page.getByRole("dialog", { name: "¿Cuándo venís?" });
  await expect(async () => {
    if (!(await sheet.isVisible()))
      await page.getByRole("radio", { name: /Corte/ }).click();
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await showWeekOf(page, slotDate);
  await expect(
    page.getByRole("button", { name: slotName(slotDate, slotTime) }),
  ).toBeVisible();
  const cron = "/api/cron/deposit-holds";
  expect((await request.get(cron)).status()).toBe(401);
  expect(
    (
      await request.get(cron, {
        headers: { Authorization: "Bearer incorrect" },
      })
    ).status(),
  ).toBe(401);
  const runCron = () =>
    request.get(cron, {
      headers: { Authorization: `Bearer ${E2E_CRON_SECRET}` },
    });
  const response = await runCron();
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ expired: 1 });
  expect(await readBooking(hold.id)).toMatchObject({ status: "expired" });
  expect(await (await runCron()).json()).toMatchObject({ expired: 0 });

  // Fake Cloudinary credentials: seed the committed free-slot upload outcome.
  await seedDepositProof(hold.token, true);
  await page.goto(`/reserva/${hold.token}`, { waitUntil: "commit" });
  await expect(
    page.getByText("Recibimos tu comprobante, tu turno sigue en pie"),
  ).toBeVisible();
  expect(await readBooking(hold.id)).toMatchObject({
    status: "pending_deposit",
    late_proof: true,
  });
  const barber = await barberPage(browser);
  try {
    await barber.page.goto(
      `/agenda?fecha=${localTime(startsAt).slice(0, 10)}`,
      {
        waitUntil: "commit",
      },
    );
    const queue = barber.page.getByRole("region", { name: "Señas pendientes" });
    await expect(queue.getByText("Nueva seña")).toBeVisible();
    await expect(queue.getByText("Ana tarde")).toBeVisible();
  } finally {
    await barber.close();
  }
});

test("the professional can charge at the venue, reject, and mark a started receipt as no-show", async ({
  page,
  browser,
}) => {
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  const now = Date.now();
  const seedProof = async (minutes: number, clientName: string) => {
    const startsAt = new Date(now + minutes * 60_000);
    const hold = await seedDepositHold(
      userId,
      startsAt,
      new Date(now + 60_000),
      clientName,
    );
    await seedDepositProof(hold.token);
    return { ...hold, startsAt };
  };
  const charge = await seedProof(60, "Ana local");
  const reject = await seedProof(120, "Ana rechazo");
  const absent = await seedProof(-40, "Ana ausente");
  const barber = await barberPage(browser);
  try {
    await barber.page.goto(
      `/agenda?fecha=${localTime(charge.startsAt).slice(0, 10)}`,
      { waitUntil: "commit" },
    );
    const queue = barber.page.getByRole("region", { name: "Señas pendientes" });
    const card = (client: string) =>
      queue.locator(":scope > div").filter({ hasText: client });
    await card("Ana local")
      .getByRole("button", { name: "Cobrar todo en el local" })
      .click();
    await expect(card("Ana local")).toHaveCount(0);
    expect(await readBooking(charge.id)).toMatchObject({
      status: "confirmed",
      pay_at_venue: true,
    });

    const rejection = card("Ana rechazo");
    await rejection
      .getByRole("button", { name: "Rechazar comprobante" })
      .click();
    await rejection
      .getByLabel("Motivo del rechazo")
      .selectOption("not_received");
    await rejection.getByRole("button", { name: "Confirmar rechazo" }).click();
    await expect(
      barber.page.getByRole("link", { name: "Avisarle por WhatsApp" }),
    ).toBeVisible();
    expect(await readBooking(reject.id)).toMatchObject({ status: "cancelled" });
    await page.goto(`/reserva/${reject.token}`, { waitUntil: "commit" });
    await expect(
      page.getByRole("heading", { name: "Comprobante rechazado" }),
    ).toBeVisible();

    const noShow = card("Ana ausente");
    await expect(noShow.getByText("Seña sin confirmar")).toBeVisible();
    expect(await readBooking(absent.id)).toMatchObject({
      status: "pending_deposit",
    });
    await noShow.getByRole("button", { name: "No vino" }).click();
    await expect(noShow).toHaveCount(0);
    expect(await readBooking(absent.id)).toMatchObject({ status: "no_show" });
  } finally {
    await barber.close();
  }
});
