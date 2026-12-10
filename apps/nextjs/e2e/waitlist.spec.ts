import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  readWaitlist,
  seedAppointment,
  seedOnboardedBarber,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { requireE2EUserId } from "./test-config";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SLUG = "e2e-manuel";

/** Tomorrow in Buenos Aires (UTC-3, no DST): its date and 10:00 as an instant. */
const tomorrow = () => {
  const local = new Date(Date.now() - 3 * HOUR + DAY);
  const date = local.toISOString().slice(0, 10);
  return { date, tenAm: Date.parse(`${date}T13:00:00Z`) };
};

test.use({ viewport: { width: 390, height: 844 } });

test("a cancelled slot reaches the waitlist: the client joins, the barber tells them, the link opens that slot", async ({
  page,
  context,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  // The wa.me tab is never loaded: the test only checks where it points.
  await context.route("https://wa.me/**", (route) =>
    route.fulfill({ body: "ok" }),
  );
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  await seedWeeklySchedule(userId);
  const { date, tenAm } = tomorrow();
  await seedAppointment(userId, {
    startsAt: new Date(tenAm).toISOString(),
    endsAt: new Date(tenAm + HOUR / 2).toISOString(),
    createdAt: new Date(tenAm - 72 * HOUR).toISOString(),
    clientName: "Beto",
  });
  await signInAsE2EUser(page);

  // The client joins from the public page: tomorrow, in the morning.
  await page.goto(`/${SLUG}`, { waitUntil: "commit" });
  const sheet = page.getByRole("dialog", { name: "Lista de espera" });
  // A tap before hydration is lost: tap again until the sheet opens.
  await expect(async () => {
    await page
      .getByRole("button", { name: "Avisame si se libera un turno" })
      .click();
    await expect(sheet).toBeVisible({ timeout: 2000 });
  }).toPass();
  await sheet.getByLabel("Tu nombre").fill("Ana");
  await sheet.getByLabel("Tu WhatsApp").fill("2984 555-001");
  await sheet.getByLabel("¿Qué día?").selectOption(date);
  await sheet.getByRole("button", { name: "Mañana" }).click();
  // Push is optional: keep this run on the WhatsApp path.
  const push = sheet.getByLabel(/Avisame al celular/);
  if (await push.isVisible()) await push.uncheck();
  await sheet.getByRole("button", { name: "Anotarme" }).click();
  await expect(sheet.getByText(/Listo, te anotamos/)).toBeVisible();
  expect(await readWaitlist(userId)).toEqual([
    {
      client_name: "Ana",
      client_phone: "5492984555001",
      preferred_date: date,
      preferred_band: "morning",
      status: "active",
      channels: [],
    },
  ]);

  // Nothing freed yet: no waitlist section for the barber.
  await page.goto("/agenda/clientes", { waitUntil: "commit" });
  await expect(
    page.getByRole("region", { name: "Tus clientes" }),
  ).toBeVisible();
  const notices = page.getByRole("region", {
    name: "Avisar a lista de espera",
  });
  await expect(notices).toHaveCount(0);

  // The barber cancels Beto's 10:00.
  await page.goto(`/agenda?fecha=${date}`, { waitUntil: "commit" });
  await page.getByRole("button", { name: /Beto/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Cancelar turno" }).click();
  await dialog.getByRole("button", { name: "Sí, cancelar" }).click();
  // The sheet keeps the "Turno cancelado" result until dismissed; closing it
  // also proves the cancel answered before leaving (else the request aborts).
  await dialog.getByRole("button", { name: "Volver a la agenda" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Beto/ })).toHaveCount(0);

  // Clientes offers it to Ana, with the message and the booking link.
  await page.goto("/agenda/clientes", { waitUntil: "commit" });
  const tellAna = notices.getByRole("link", {
    name: /^Avisar por WhatsApp a Ana del turno del .+, 10:00$/,
  });
  await expect(tellAna).toBeVisible();
  const href = decodeURIComponent((await tellAna.getAttribute("href")) ?? "");
  expect(href).toMatch(
    new RegExp(
      `^https://wa\\.me/5492984555001\\?text=Hola Ana, se liberó un turno el .+ a las 10:00 con Manuel Pérez\\. Si te sirve, reservalo acá: https?://[^/]+/${SLUG}\\?fecha=${date}&hora=10:00$`,
    ),
  );
  const popup = context.waitForEvent("page");
  await tellAna.click();
  await (await popup).close();
  await expect
    .poll(async () => (await readWaitlist(userId))[0])
    .toMatchObject({ status: "notified", channels: ["whatsapp_manual"] });
  await expect(notices).toHaveCount(0);

  // The link opens the public page on that day and time.
  await page.goto(`/${SLUG}?fecha=${date}&hora=10:00`, { waitUntil: "commit" });
  await expect(
    page.getByText(/Se liberó un turno: Mañana a las 10:00/),
  ).toBeVisible();
  // The time is already picked: choosing the service shows it ready to continue.
  const proceed = page.getByRole("button", {
    name: "Continuar · Mañana 10:00",
  });
  await expect(async () => {
    await page.getByRole("radio", { name: /Corte/ }).click();
    await expect(proceed).toBeVisible({ timeout: 2000 });
  }).toPass();

  expect(problems).toEqual([]);
});
