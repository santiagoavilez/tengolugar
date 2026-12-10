import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  seedOnboardedBarber,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { requireE2EUserId } from "./test-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(__dirname, "screenshots");

const VIEWPORTS = [
  { name: "mobile", size: { width: 390, height: 844 } },
  { name: "desktop", size: { width: 1280, height: 800 } },
];

const shot = async (
  page: Page,
  testInfo: TestInfo,
  view: string,
  step: string,
) => {
  await page.waitForTimeout(500);
  const body = await page.screenshot({
    path: path.join(SHOTS, `agenda-day-${view}-${step}.png`),
    fullPage: true,
  });
  await testInfo.attach(`${view}-${step}`, { body, contentType: "image/png" });
};

// "YYYY-MM-DD" of the next Monday after today (Buenos Aires is UTC-3, no DST),
// so the data never depends on the real clock or on today's weekday.
// A Monday at least three days away, so the day never becomes today mid-run.
const nextMonday = () => {
  const now = new Date(Date.now() - 3 * 3_600_000);
  const soonest = (8 - now.getUTCDay()) % 7 || 7;
  const toMonday = soonest < 3 ? soonest + 7 : soonest;
  return new Date(now.getTime() + toMonday * 86_400_000)
    .toISOString()
    .slice(0, 10);
};
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

const guardErrors = (page: Page) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    // The dev tRPC logger prints the expected "slot taken" rejection as an error.
    if (m.text().includes("Ese horario ya está ocupado")) return;
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
};

for (const { name, size } of VIEWPORTS) {
  test.describe(`day agenda (${name})`, () => {
    test.use({ viewport: size });

    test("shows the day, enters an appointment, blocks time and cancels", async ({
      page,
    }, testInfo) => {
      const problems = guardErrors(page);
      const monday = nextMonday();

      const userId = requireE2EUserId();
      await seedOnboardedBarber(userId);
      await seedService(userId, {
        name: "Corte",
        durationMin: 30,
        price: 8000,
      });
      await seedWeeklySchedule(userId);
      await signInAsE2EUser(page);

      // Today, in the account zone, with the open hours drawn.
      await page.goto("/agenda", { waitUntil: "commit" });
      await expect(
        page.getByRole("heading", { name: "Tu agenda", level: 1 }),
      ).toBeVisible();
      await expect(page.getByText(/^Hoy · /)).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Agenda", exact: true }),
      ).toHaveAttribute("aria-current", "page");
      await expect(page.getByTestId("open-range")).toHaveCount(2);
      await shot(page, testInfo, name, "1-today");

      // A fixed future day: the date lives in the URL.
      await page.goto(`/agenda?fecha=${monday}`, { waitUntil: "commit" });
      await expect(
        page.getByText("Lunes", { exact: false }).first(),
      ).toBeVisible();
      const tap = (time: string) =>
        page.getByRole("button", {
          name: `Agregar a las ${time}`,
          exact: true,
        });

      // Appointment that arrived by WhatsApp: tap 10:00.
      await tap("10:00").click();
      let dialog = page.getByRole("dialog");
      await expect(dialog.getByLabel("Hora de inicio")).toHaveValue("10:00");
      await dialog.getByLabel("Nombre del cliente").fill("Juan");
      await dialog.getByLabel("WhatsApp (opcional)").fill("5492984123456");
      await shot(page, testInfo, name, "2-form");
      await dialog.getByRole("button", { name: "Guardar turno" }).click();

      const appointment = page.getByRole("button", { name: /Juan/ });
      await expect(appointment).toBeVisible();
      await expect(appointment).toContainText("10:00–10:30");
      await expect(appointment).toContainText("Corte");

      // The same hour is taken: blocking it from another slot is refused
      // inline, and the dialog stays open.
      await tap("11:00").click();
      dialog = page.getByRole("dialog");
      await dialog.getByRole("tab", { name: "Bloquear" }).click();
      await dialog.getByLabel("Hora de inicio").fill("10:00");
      await dialog.getByRole("button", { name: "30 min" }).click();
      await dialog.getByRole("button", { name: "Bloquear horario" }).click();
      await expect(dialog.getByRole("alert")).toHaveText(
        "Ese horario ya está ocupado",
      );
      await shot(page, testInfo, name, "3-conflict");

      // A free hour works from the same dialog.
      await dialog.getByLabel("Hora de inicio").fill("12:00");
      await dialog.getByLabel("Nota (opcional)").fill("Trámite");
      await dialog.getByRole("button", { name: "Bloquear horario" }).click();
      const blocked = page.getByRole("button", { name: /Bloqueado/ });
      await expect(blocked).toContainText("Bloqueado · Trámite");
      await expect(blocked).toContainText("12:00–12:30");
      await shot(page, testInfo, name, "4-booked");

      // Details, then cancel with confirmation.
      await appointment.click();
      dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("10:00–10:30");
      await expect(
        dialog.getByRole("link", { name: "5492984123456" }),
      ).toHaveAttribute("href", "https://wa.me/5492984123456");
      await expect(
        dialog.getByRole("link", { name: "Recordar por WhatsApp" }),
      ).toHaveAttribute(
        "href",
        /^https:\/\/wa\.me\/5492984123456\?text=Hola%20Juan%2C%20te%20recuerdo/,
      );
      // A booking the barber entered has no push reminder: WhatsApp it is.
      await expect(dialog).toContainText("Pendiente: recordale por WhatsApp");
      await shot(page, testInfo, name, "5-detail");
      await dialog.getByRole("button", { name: "Cancelar turno" }).click();
      await dialog.getByRole("button", { name: "Sí, cancelar" }).click();
      // The sheet keeps the "Turno cancelado" result until dismissed.
      await dialog.getByRole("button", { name: "Volver a la agenda" }).click();
      await expect(appointment).toHaveCount(0);
      await expect(blocked).toBeVisible();
      await shot(page, testInfo, name, "6-cancelled");

      // The cancelled slot is free again.
      await tap("10:00").click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Cancelar", exact: true })
        .click();

      // Day navigation keeps the date in the URL.
      await page.getByRole("button", { name: "Día siguiente" }).click();
      await expect(page).toHaveURL(new RegExp(`fecha=${addDays(monday, 1)}$`));
      await expect(blocked).toHaveCount(0);
      await page.getByRole("button", { name: "Día anterior" }).click();
      await expect(page).toHaveURL(new RegExp(`fecha=${monday}$`));
      await expect(blocked).toBeVisible();
      await page.reload({ waitUntil: "commit" });
      await expect(blocked).toBeVisible();

      expect(problems, problems.join("\n")).toEqual([]);
    });

    test("points to Horarios and Servicios when the barber has nothing set up", async ({
      page,
    }, testInfo) => {
      const problems = guardErrors(page);
      await seedOnboardedBarber(requireE2EUserId());
      await signInAsE2EUser(page);

      await page.goto("/agenda", { waitUntil: "commit" });
      await expect(
        page.getByText(/Todavía no cargaste tus horarios/),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Cargar horarios" }),
      ).toHaveAttribute("href", "/agenda/horarios");
      await shot(page, testInfo, name, "7-no-schedule");

      // Closed column, 08:00-21:00: blocking still works, appointments need a service.
      await page
        .getByRole("button", { name: "Agregar a las 10:00", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await expect(
        dialog.getByText(/al menos un servicio activo/),
      ).toBeVisible();
      await expect(
        dialog.getByRole("link", { name: "Crear un servicio" }),
      ).toHaveAttribute("href", "/agenda/servicios");
      await dialog.getByRole("tab", { name: "Bloquear" }).click();
      await expect(
        dialog.getByText(/fuera de tu horario de atención/),
      ).toBeVisible();
      await dialog.getByRole("button", { name: "Bloquear horario" }).click();
      await expect(
        page.getByRole("button", { name: /Bloqueado/ }),
      ).toBeVisible();

      // Profile lives under Mi página, and comes back to the hub.
      await page.getByRole("link", { name: "Mi página", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Mi página", level: 1 }),
      ).toBeVisible();
      await shot(page, testInfo, name, "8-page");
      await page.getByRole("link", { name: /^Perfil y link público/ }).click();
      await expect(
        page.getByRole("heading", { name: "Perfil", level: 1 }),
      ).toBeVisible();
      await expect(page.getByText("e2e-manuel")).toBeVisible();

      expect(problems, problems.join("\n")).toEqual([]);
    });
  });
}
