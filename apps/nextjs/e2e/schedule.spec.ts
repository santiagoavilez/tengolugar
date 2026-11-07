import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import { resetUserData, seedOnboardedBarber } from "./helpers/db";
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
    path: path.join(SHOTS, `schedule-${view}-${step}.png`),
    fullPage: true,
  });
  await testInfo.attach(`${view}-${step}`, { body, contentType: "image/png" });
};

// "YYYY-MM-DD" of today + n days, from the real clock (Buenos Aires is UTC-3, no DST).
const dateIn = (days: number) =>
  new Date(Date.now() - 3 * 3_600_000 + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

for (const { name, size } of VIEWPORTS) {
  test.describe(`schedule (${name})`, () => {
    test.use({ viewport: size });

    test("sets the weekly schedule and manages exceptions", async ({
      page,
    }, testInfo) => {
      const problems: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(`console: ${m.text()}`);
      });
      page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

      await seedOnboardedBarber(requireE2EUserId());
      await signInAsE2EUser(page);
      await page.goto("/agenda/horarios", { waitUntil: "commit" });

      await expect(
        page.getByRole("heading", { name: "Horarios", level: 1 }),
      ).toBeVisible();
      // A screen under Ajustes: that tab is current.
      await expect(
        page
          .getByRole("navigation", { name: "Secciones de tu agenda" })
          .getByRole("link", { name: "Ajustes" }),
      ).toHaveAttribute("aria-current", "page");
      await expect(page.getByText(/no tenés días libres/i)).toBeVisible();
      await shot(page, testInfo, name, "1-empty");

      // Suggested schedule only fills the form: Guardar is still needed.
      await page
        .getByRole("button", { name: /usar horario sugerido/i })
        .click();
      await expect(page.getByText("Tenés cambios sin guardar")).toBeVisible();

      // Close Saturday afternoon (second range of Sábado).
      await page
        .getByRole("button", { name: "Quitar horario 2 del Sábado" })
        .click();

      // An overlap is reported and cannot be saved.
      await page.getByLabel("Lunes: fin del horario 1").fill("17:00");
      await expect(
        page.getByText("Lunes: los horarios se superponen"),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Guardar horarios" }),
      ).toBeDisabled();
      await shot(page, testInfo, name, "2-overlap");
      await page.getByLabel("Lunes: fin del horario 1").fill("13:00");
      await expect(
        page.getByText("Lunes: los horarios se superponen"),
      ).toHaveCount(0);

      await page.getByRole("button", { name: "Guardar horarios" }).click();
      await expect(page.getByText("Tenés cambios sin guardar")).toHaveCount(0);

      // Persisted after a reload; Sunday closed, Saturday only the morning.
      await page.reload({ waitUntil: "commit" });
      await expect(page.getByLabel("Sábado: fin del horario 1")).toHaveValue(
        "13:00",
      );
      await expect(page.getByLabel("Sábado: inicio del horario 2")).toHaveCount(
        0,
      );
      await expect(page.getByLabel("Lunes: inicio del horario 2")).toHaveValue(
        "16:00",
      );
      await expect(
        page.getByRole("switch", { name: "Domingo" }),
      ).not.toBeChecked();
      await shot(page, testInfo, name, "3-saved");

      // Vacation (inclusive end) and a day off.
      await page.getByRole("button", { name: "Agregar", exact: true }).click();
      let dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Vacaciones" }).click();
      await dialog.getByLabel("Desde").fill(dateIn(20));
      await dialog.getByLabel("Hasta (inclusive)").fill(dateIn(27));
      await dialog.getByLabel("Nota (opcional)").fill("Viaje");
      await shot(page, testInfo, name, "4-exception-form");
      await dialog
        .getByRole("button", { name: "Agregar", exact: true })
        .click();

      const items = page
        .getByRole("list", { name: "Días libres y vacaciones" })
        .getByRole("listitem");
      await expect(items).toHaveCount(1);
      await expect(items.first()).toContainText("Vacaciones ·");
      await expect(items.first()).toContainText(" al ");
      await expect(items.first()).toContainText("Viaje");

      await page.getByRole("button", { name: "Agregar", exact: true }).click();
      dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Día libre" }).click();
      await dialog.getByLabel("Fecha").fill(dateIn(5));
      await dialog
        .getByRole("button", { name: "Agregar", exact: true })
        .click();
      await expect(items).toHaveCount(2);
      await expect(items.first()).toContainText("Día libre ·");
      await shot(page, testInfo, name, "5-exceptions");

      // Delete the vacation after confirming.
      await items
        .filter({ hasText: "Vacaciones" })
        .getByRole("button", { name: /^Eliminar/ })
        .click();
      await page.getByRole("button", { name: "Sí, eliminar" }).click();
      await expect(items).toHaveCount(1);
      await expect(items.first()).toContainText("Día libre ·");

      expect(problems, problems.join("\n")).toEqual([]);
    });
  });
}

test("sends a barber who has not onboarded to /agenda", async ({ page }) => {
  await resetUserData(requireE2EUserId());
  await signInAsE2EUser(page);
  await page.goto("/agenda/horarios", { waitUntil: "commit" });

  await expect(page).toHaveURL(/\/agenda$/);
  await expect(
    page.getByRole("heading", { name: "Creá tu cuenta" }),
  ).toBeVisible();
});
