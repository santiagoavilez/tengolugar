import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Page, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  resetBookingRateLimit,
  seedBlock,
  seedOnboardedBarber,
  seedProfileDetails,
  seedPublicPhoneProof,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { dayColumn, showWeekOf, slotName } from "./helpers/week-grid";
import { BASE_URL, E2E_CRON_SECRET, requireE2EUserId } from "./test-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, "screenshots");

const VIEWPORTS = [
  { name: "mobile", size: { width: 390, height: 844 } },
  { name: "desktop", size: { width: 1280, height: 800 } },
];

const SLUG = "e2e-manuel";

const shot = async (
  page: Page,
  testInfo: TestInfo,
  view: string,
  step: string,
) => {
  await page.waitForTimeout(400);
  const body = await page.screenshot({
    path: path.join(SHOTS, `public-booking-${view}-${step}.png`),
    fullPage: true,
  });
  await testInfo.attach(`${view}-${step}`, { body, contentType: "image/png" });
};

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
// Today in Buenos Aires (UTC-3, no DST): the barber's zone, not the runner's.
const todayBA = () =>
  new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
// Buenos Aires wall clock -> ISO instant.
const baInstant = (date: string, hhmm: string) => `${date}T${hhmm}:00-03:00`;

// The only service renders preselected, so a tap before hydration looks done
// but opens nothing: tap until the day and time sheet is up.
const openService = (page: Page) =>
  expect(async () => {
    const sheet = page.getByRole("dialog", { name: "¿Cuándo venís?" });
    // A slow first open must not send a second tap at the covered radio.
    if (!(await sheet.isVisible()))
      await page.getByRole("radio", { name: /Corte/ }).click();
    await expect(sheet).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

// next dev only: a Turbopack rebuild refresh racing a navigation cuts the RSC
// stream. A production build never throws it (checked 2026-12-10). It arrives
// as a page error or, once React's error boundary logs it, as a console error.
const DEV_STREAM_CUT = "Error: Connection closed.";

const guardErrors = (page: Page) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    // The dev tRPC logger prints the expected "slot taken" rejection as an error.
    if (m.text().includes("Ese horario")) return;
    if (m.text().includes(DEV_STREAM_CUT)) return;
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => {
    if (e.message === "Connection closed.") return;
    problems.push(`pageerror: ${e.message}`);
  });
  return problems;
};

/** A signed-in barber in their own browser context: the visitor stays anonymous. */
const barberPage = async (
  browser: Browser,
  size: (typeof VIEWPORTS)[0]["size"],
) => {
  const context = await browser.newContext({
    viewport: size,
    baseURL: BASE_URL,
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: BASE_URL,
  });
  const page = await context.newPage();
  await signInAsE2EUser(page);
  return { page, close: () => context.close() };
};

const seedBarber = async () => {
  const userId = requireE2EUserId();
  // Every spec books from localhost: earlier ones would use up the 5/hour IP limit.
  await resetBookingRateLimit();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  await seedWeeklySchedule(userId);
  await seedProfileDetails(userId, {
    whatsapp: "5492984123456",
    bio: "Cortes clásicos y barba",
    locationName: "Barbería Centro",
    locationAddress: "Roca 123",
    city: "General Roca",
    province: "Río Negro",
  });
  return userId;
};

for (const { name, size } of VIEWPORTS) {
  test.describe(`public booking (${name})`, () => {
    test.use({ viewport: size });

    test("a visitor books, sees it from the private link, the barber sees it, the visitor cancels", async ({
      page,
      browser,
    }, testInfo) => {
      const problems = guardErrors(page);
      const userId = await seedBarber();
      await seedPublicPhoneProof(page, userId, "5492984111222");
      const date = addDays(todayBA(), 3);

      // Anonymous: no Clerk session in this context.
      await page.goto(`/${SLUG}`, { waitUntil: "commit" });
      await expect(
        page.getByRole("heading", { name: "Manuel Pérez", level: 1 }),
      ).toBeVisible();
      await expect(page).toHaveTitle(/Manuel Pérez/);
      await expect(page.getByText("Cortes clásicos y barba")).toBeVisible();
      // The clock decides open or closed; either way the chip is there.
      await expect(
        page.getByText(/^(Abierto ahora · Cierra a las|Cerrado)/),
      ).toBeVisible();
      await expect(page.getByText(/^Desde \$/)).toBeVisible();
      // e2e runs without a map ID: no Google map, the address stays.
      await expect(
        page.getByRole("region", { name: "Mapa de Barbería Centro" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: "Cómo llegar" }),
      ).toHaveAttribute(
        "href",
        /query=Barber%C3%ADa%20Centro%2C%20Roca%20123%2C%20General%20Roca%2C%20R%C3%ADo%20Negro%2C%20Argentina/,
      );
      await expect(
        page.getByText("Roca 123, General Roca, Río Negro"),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Horarios", level: 2 }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Escribir por WhatsApp" }),
      ).toHaveAttribute("href", /wa\.me/);
      await expect(
        page.getByRole("link", { name: "Elegir día y hora" }),
      ).toBeVisible();
      await shot(page, testInfo, name, "1-page");

      // 1) service, then the sheet: 2) the week grid, 3) a time.
      await openService(page);
      await showWeekOf(page, date);
      await expect(
        page.getByRole("button", { name: slotName(date, "10:00") }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: slotName(date, "08:30") }),
      ).toHaveCount(0);
      await page.getByRole("button", { name: slotName(date, "10:00") }).click();
      await shot(page, testInfo, name, "2-slots");

      // 4) name + WhatsApp, on the sheet's second view.
      await page.getByRole("button", { name: /^Continuar/ }).click();
      await page.getByLabel("Tu nombre").fill("Juan");
      await page.getByLabel("Tu WhatsApp").fill("2984 111222");
      await shot(page, testInfo, name, "3-form");
      await page.getByRole("button", { name: "Confirmar turno" }).click();

      await expect(page.getByText("¡Listo, Juan!")).toBeVisible();
      await expect(page.getByText("10:00–10:30")).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Avisale por WhatsApp/ }),
      ).toHaveAttribute(
        "href",
        /^https:\/\/wa\.me\/5492984123456\?text=Hola%20Manuel/,
      );
      await shot(page, testInfo, name, "4-confirmation");

      // The confirmation is its own page: a reload keeps it.
      await expect(page).toHaveURL(/\/reserva\/[A-Za-z0-9_-]{43}\?nuevo=1$/);
      await page.reload({ waitUntil: "commit" });
      await expect(page.getByText("¡Listo, Juan!")).toBeVisible();

      // The private link shows the booking, and is never indexed.
      await page.getByRole("link", { name: "Ver o cancelar mi turno" }).click();
      await expect(page).toHaveURL(/\/reserva\/[A-Za-z0-9_-]{43}$/);
      // By role: Next's route announcer may repeat the title as text.
      await expect(
        page.getByRole("heading", { name: "Tu turno está confirmado" }),
      ).toBeVisible();
      await expect(page.getByText("10:00–10:30")).toBeVisible();
      await expect(page.getByText("Corte", { exact: true })).toBeVisible();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        /noindex/,
      );
      await shot(page, testInfo, name, "5-booking");
      const bookingUrl = page.url();

      // Back on the barber's page, this browser lists it under "Tus turnos".
      await page.goto(`/${SLUG}`, { waitUntil: "commit" });
      await expect(
        page.getByRole("heading", { name: "Tus turnos" }),
      ).toBeVisible();
      await page.getByRole("link", { name: /Corte.*10:00–10:30/ }).click();
      await expect(page).toHaveURL(bookingUrl);

      // The barber sees it on the day agenda (their own context, signed in).
      const barber = await barberPage(browser, size);
      await barber.page.goto(`/agenda?fecha=${date}`, { waitUntil: "commit" });
      const appointment = barber.page.getByRole("button", { name: /Juan/ });
      await expect(appointment).toContainText("10:00–10:30");
      await expect(appointment).toContainText("Corte");

      // The barber copies the public link from the profile and can open the page.
      await barber.page.goto("/agenda/perfil", { waitUntil: "commit" });
      await expect(
        barber.page.getByRole("link", { name: "Ver mi página" }),
      ).toHaveAttribute("href", `/${SLUG}`);
      await barber.page.getByRole("button", { name: "Copiar link" }).click();
      await expect(
        barber.page.getByRole("button", { name: "¡Link copiado!" }),
      ).toBeVisible();
      expect(
        await barber.page.evaluate(() => navigator.clipboard.readText()),
      ).toBe(`${BASE_URL}/${SLUG}`);
      await shot(barber.page, testInfo, name, "11-profile-link");

      // The visitor cancels from the link, with an inline confirmation.
      await page.getByRole("button", { name: "Cancelar turno" }).click();
      await shot(page, testInfo, name, "6-confirm-cancel");
      await page.getByRole("button", { name: "Sí, cancelar" }).click();
      await expect(page.getByText("Turno cancelado")).toBeVisible();
      await shot(page, testInfo, name, "7-cancelled");

      // Gone from the barber's agenda; the freed slot is offered again.
      await barber.page.goto(`/agenda?fecha=${date}`, { waitUntil: "commit" });
      await expect(
        barber.page.getByRole("button", {
          name: "Agregar a las 10:00",
          exact: true,
        }),
      ).toBeVisible();
      await expect(appointment).toHaveCount(0);
      await page.goto(bookingUrl, { waitUntil: "commit" });
      await expect(page.getByText("Turno cancelado")).toBeVisible();
      await page
        .getByRole("link", { name: "Reservar otro turno" })
        .first()
        .click();
      // A cancelled booking is no longer listed: the page forgets it. (Checked
      // in storage: an absent heading would also pass before the list loads.)
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("turno:my-bookings")),
        )
        .toBe("[]");
      await expect(
        page.getByRole("heading", { name: "Tus turnos" }),
      ).toHaveCount(0);
      await openService(page);
      await showWeekOf(page, date);
      await expect(
        page.getByRole("button", { name: slotName(date, "10:00") }),
      ).toBeVisible();

      await barber.close();
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test("a slot the barber blocked is not offered, and one taken while filling the form is refused", async ({
      page,
    }, testInfo) => {
      const problems = guardErrors(page);
      const userId = await seedBarber();
      const date = addDays(todayBA(), 2);
      await seedPublicPhoneProof(page, userId, "5492984333444");
      await seedBlock(userId, {
        startsAt: baInstant(date, "10:00"),
        endsAt: baInstant(date, "10:30"),
        note: "Trámite",
      });

      await page.goto(`/${SLUG}`, { waitUntil: "commit" });
      await openService(page);
      await showWeekOf(page, date);
      await expect(
        page.getByRole("button", { name: slotName(date, "09:30") }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: slotName(date, "10:30") }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: slotName(date, "10:00") }),
      ).toHaveCount(0);

      // Somebody else (here, the barber) takes 11:00 while this visitor types.
      await page.getByRole("button", { name: slotName(date, "11:00") }).click();
      await page.getByRole("button", { name: /^Continuar/ }).click();
      await page.getByLabel("Tu nombre").fill("Pedro");
      await page.getByLabel("Tu WhatsApp").fill("2984 333444");
      await seedBlock(userId, {
        startsAt: baInstant(date, "11:00"),
        endsAt: baInstant(date, "11:30"),
        note: "Banco",
      });
      await page.getByRole("button", { name: "Confirmar turno" }).click();

      await expect(
        page.getByText("Ese horario ya no está disponible. Elegí otro."),
      ).toBeVisible();
      // Back to the times; the typed details stay for the next pick.
      await expect(page.getByLabel("Tu nombre")).toBeHidden();
      await expect(
        page.getByRole("button", { name: slotName(date, "11:00") }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: slotName(date, "11:30") }),
      ).toBeVisible();
      await shot(page, testInfo, name, "8-conflict");

      expect(problems, problems.join("\n")).toEqual([]);
    });

    test("says so when a day has no free times", async ({ page }, testInfo) => {
      const problems = guardErrors(page);
      const userId = await seedBarber();
      const date = addDays(todayBA(), 1);
      // Whole day blocked.
      await seedBlock(userId, {
        startsAt: baInstant(date, "00:00"),
        endsAt: baInstant(addDays(date, 1), "00:00"),
        note: "Vacaciones",
      });

      await page.goto(`/${SLUG}`, { waitUntil: "commit" });
      await openService(page);
      await showWeekOf(page, date);
      await expect(dayColumn(page, date)).toContainText("Sin turnos");
      await expect(dayColumn(page, date).getByRole("button")).toHaveCount(0);
      await shot(page, testInfo, name, "9-empty-day");

      expect(problems, problems.join("\n")).toEqual([]);
    });
  });
}

test.describe("public routes (anonymous)", () => {
  test("an unknown barber is a 404 page, and the app routes stay private", async ({
    page,
  }, testInfo) => {
    const problems = guardErrors(page);
    await seedBarber();

    const response = await page.goto("/no-existe-este-barbero", {
      waitUntil: "commit",
    });
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "No encontramos a este profesional" }),
    ).toBeVisible();
    await shot(page, testInfo, "mobile", "10-not-found");

    // An unknown or malformed token says so; nothing about other bookings.
    await page.goto(`/reserva/${"x".repeat(43)}`, { waitUntil: "commit" });
    await expect(page.getByText("No encontramos este turno")).toBeVisible();

    // The reminder cron is reachable without a session, but only with the secret.
    const cron = "/api/cron/booking-reminders";
    expect((await page.request.get(cron)).status()).toBe(401);
    expect(
      (
        await page.request.get(cron, {
          headers: { authorization: "Bearer wrong" },
        })
      ).status(),
    ).toBe(401);
    const run = await page.request.get(cron, {
      headers: { authorization: `Bearer ${E2E_CRON_SECRET}` },
    });
    expect(run.status()).toBe(200);
    // WhatsApp codes are off in e2e (playwright.config.ts), so the summary has
    // no whatsappSent/whatsappFailed/whatsappUnconfirmed counters.
    expect(await run.json()).toEqual({
      sent: expect.any(Number),
      dropped: expect.any(Number),
      failed: expect.any(Number),
      unconfirmed: expect.any(Number),
      waitlistExpired: expect.any(Number),
      rateLimitsPurged: expect.any(Number),
      copilotTracesPurged: expect.any(Number),
      photosDeleted: {
        deleted: expect.any(Number),
        stopped: expect.any(Boolean),
      },
    });

    // Reserved words are not barber pages: the middleware still sends them to
    // the app's own sign-in, never Clerk's hosted page (its URL has /sign-in too).
    const ownSignIn = new RegExp(`^${BASE_URL}/sign-in`);
    await page.goto("/agenda", { waitUntil: "commit" });
    await expect(page).toHaveURL(ownSignIn);
    await page.goto("/agenda/perfil", { waitUntil: "commit" });
    await expect(page).toHaveURL(ownSignIn);

    // Expected noise: the dev tRPC logger prints the NOT_FOUND we provoked, and
    // the browser reports the two 404s, and Clerk's sign-in page a CSP note.
    expect(
      problems.filter(
        (p) =>
          !p.includes("No encontramos este turno") &&
          !p.includes("status of 404") &&
          !p.includes("'script-src' was not explicitly set"),
      ),
    ).toEqual([]);
  });
});
