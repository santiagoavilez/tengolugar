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
const DAY = 24 * HOUR;

/** Tomorrow 10:00 in Buenos Aires (UTC-3, no DST), as an instant. */
const tomorrowAtTen = () => {
  const local = new Date(Date.now() - 3 * HOUR + DAY);
  return Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
    13,
  );
};

test.use({ viewport: { width: 390, height: 844 } });

test("the barber empties tomorrow's WhatsApp reminders with one tap per client", async ({
  page,
  context,
}) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  // The wa.me tab is never loaded: the test only checks where it points.
  await context.route("https://wa.me/**", (route) =>
    route.fulfill({ body: "ok" }),
  );
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  const start = tomorrowAtTen();
  const ana = await seedAppointment(userId, {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + HOUR / 2).toISOString(),
    createdAt: new Date(start - 72 * HOUR).toISOString(),
    clientName: "Ana",
    clientPhone: "+54 9 299 555-0000",
  });
  // Beto takes the next half hour (the EXCLUDE constraint forbids overlap).
  const beto = await seedAppointment(userId, {
    startsAt: new Date(start + HOUR / 2).toISOString(),
    endsAt: new Date(start + HOUR).toISOString(),
    createdAt: new Date(start - 24 * HOUR).toISOString(),
    clientName: "Beto",
    clientPhone: "+54 9 299 555-1111",
  });
  await signInAsE2EUser(page);

  const list = page.getByRole("region", {
    name: "Recordatorios para mandar hoy",
  });
  // The list lives in Clientes, not on the agenda.
  await page.goto("/agenda", { waitUntil: "commit" });
  await expect(
    page.getByRole("heading", { name: "Tu agenda", level: 1 }),
  ).toBeVisible();
  await expect(list).toHaveCount(0);
  await page.goto("/agenda/clientes", { waitUntil: "commit" });

  // Everyone who booked, with the name and number they used.
  const clients = page.getByRole("region", { name: "Tus clientes" });
  await expect(
    clients.getByRole("link", { name: "WhatsApp de Ana: +54 9 299 555-0000" }),
  ).toHaveAttribute("href", "https://wa.me/5492995550000");
  await expect(
    clients.getByRole("link", { name: "WhatsApp de Beto: +54 9 299 555-1111" }),
  ).toBeVisible();
  const remindAna = list.getByRole("link", {
    name: "Recordar por WhatsApp a Ana",
  });
  await expect(remindAna).toBeVisible();
  // Booked only 24 h ahead: every booking gets a reminder, so Beto is listed too.
  await expect(
    list.getByRole("link", { name: "Recordar por WhatsApp a Beto" }),
  ).toBeVisible();
  const href = await remindAna.getAttribute("href");
  expect(decodeURIComponent(href ?? "")).toMatch(
    /^https:\/\/wa\.me\/5492995550000\?text=Hola Ana, te recuerdo tu turno de Corte mañana .+ a las 10:00 con .+\. ¿Confirmás\? Respondé SÍ o NO PUEDO\.$/,
  );

  const popup = context.waitForEvent("page");
  await remindAna.click();
  await (await popup).close();

  await expect
    .poll(async () => (await readBooking(ana))?.reminder_channel)
    .toBe("whatsapp_manual");
  expect((await readBooking(ana))?.reminder_sent_at).toEqual(expect.any(Date));
  await expect(list.getByText("Ana")).toHaveCount(0);
  expect((await readBooking(beto))?.reminder_sent_at).toBeNull();

  // The details of tomorrow say how Ana's went out, and that Beto's is pending.
  const localDate = new Date(start - 3 * HOUR).toISOString().slice(0, 10);
  await page.goto(`/agenda?fecha=${localDate}`, { waitUntil: "commit" });
  await page.getByRole("button", { name: /Ana/ }).click();
  await expect(
    page.getByRole("dialog").getByText(/^Enviado por WhatsApp el /),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Beto/ }).click();
  await expect(
    page.getByRole("dialog").getByText("Pendiente: recordale por WhatsApp"),
  ).toBeVisible();

  expect(problems).toEqual([]);
});
