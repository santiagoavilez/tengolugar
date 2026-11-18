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
  // Let toasts and dialog transitions settle before the picture.
  await page.waitForTimeout(500);
  const body = await page.screenshot({
    path: path.join(SHOTS, `services-${view}-${step}.png`),
    fullPage: view === "desktop",
  });
  await testInfo.attach(`${view}-${step}`, { body, contentType: "image/png" });
};

for (const { name, size } of VIEWPORTS) {
  test.describe(`services (${name})`, () => {
    test.use({ viewport: size });

    test("creates, edits and deactivates services", async ({
      page,
    }, testInfo) => {
      const problems: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(`console: ${m.text()}`);
      });
      page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

      await seedOnboardedBarber(requireE2EUserId());
      await signInAsE2EUser(page);
      await page.goto("/agenda/servicios", { waitUntil: "commit" });

      await expect(
        page.getByRole("heading", { name: "Servicios", level: 1 }),
      ).toBeVisible();
      // A screen under Ajustes: that tab is current.
      await expect(
        page
          .getByRole("navigation", { name: "Secciones de tu agenda" })
          .getByRole("link", { name: "Ajustes" }),
      ).toHaveAttribute("aria-current", "page");
      await expect(page.getByText(/agregá tu primer servicio/i)).toBeVisible();
      await shot(page, testInfo, name, "1-empty");

      // Create "Corte" 30 min $8000, with validation first.
      await page.getByRole("button", { name: "Agregar servicio" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button", { name: "Guardar" }).click();
      await expect(
        dialog.getByText("Ingresá el nombre del servicio"),
      ).toBeVisible();
      await expect(dialog.getByText("Ingresá el precio")).toBeVisible();
      await dialog.getByLabel("Nombre").fill("Corte");
      await dialog.getByRole("button", { name: "30 min", exact: true }).click();
      await dialog.getByRole("button", { name: /^\$\s8\.000$/ }).click();
      await shot(page, testInfo, name, "2-form");
      await dialog.getByRole("button", { name: "Guardar" }).click();

      const corte = page.getByRole("listitem").filter({ hasText: "Corte" });
      await expect(corte).toBeVisible();
      await expect(corte).toContainText("30 min");
      await expect(corte).toContainText(/\$\s8\.000/);

      // Edit the price: two steps of $500.
      await page
        .getByRole("button", { name: "Editar Corte", exact: true })
        .click();
      const more = page.getByRole("dialog").getByRole("button", {
        name: "Sumar $500",
      });
      await more.click();
      await more.click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Guardar" })
        .click();
      await expect(corte).toContainText(/\$\s9\.000/);

      // Create "Barba" 1 h 30 min, then deactivate it.
      await page.getByRole("button", { name: "Agregar servicio" }).click();
      await page.getByRole("dialog").getByLabel("Nombre").fill("Barba");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "1 h 30 min", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /^\$\s5\.000$/ })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Guardar" })
        .click();
      const barba = page.getByRole("listitem").filter({ hasText: "Barba" });
      await expect(barba).toContainText("1 h 30 min");

      await page.getByRole("button", { name: "Desactivar Barba" }).click();
      await expect(barba.getByText("Inactivo")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Reactivar Barba" }),
      ).toBeVisible();

      // Inactive goes last, active stays first.
      const items = page
        .getByRole("list", { name: "Tus servicios" })
        .getByRole("listitem");
      await expect(items).toHaveCount(2);
      await expect(items.first()).toContainText("Corte");
      await expect(items.last()).toContainText("Barba");
      await shot(page, testInfo, name, "3-list");

      // Persisted: survives a reload.
      await page.reload({ waitUntil: "commit" });
      await expect(items.last()).toContainText("Inactivo");

      // Sub-nav leads back to the day agenda, which keeps its own current mark.
      await page.getByRole("link", { name: "Agenda", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Tu agenda" }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Agenda", exact: true }),
      ).toHaveAttribute("aria-current", "page");

      expect(problems, problems.join("\n")).toEqual([]);
    });
  });
}

test("sends a barber who has not onboarded to /agenda", async ({ page }) => {
  await resetUserData(requireE2EUserId());
  await signInAsE2EUser(page);
  await page.goto("/agenda/servicios", { waitUntil: "commit" });

  await expect(page).toHaveURL(/\/agenda$/);
  await expect(
    page.getByRole("heading", { name: "Creá tu cuenta" }),
  ).toBeVisible();
});
