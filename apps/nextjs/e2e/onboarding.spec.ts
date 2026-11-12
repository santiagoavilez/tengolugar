import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import { resetUserData } from "./helpers/db";
import { requireE2EUserId } from "./test-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.join(__dirname, "fixtures", "barber.png");
const SHOTS = path.join(__dirname, "screenshots");

const VIEWPORTS = [
  { name: "mobile", size: { width: 390, height: 844 } },
  { name: "desktop", size: { width: 1280, height: 800 } },
];

/** Cloudinary is never reached: uploads echo the signed public_id, images are a local fixture. */
const stubCloudinary = async (page: Page) => {
  await page.route("https://api.cloudinary.com/**", async (route) => {
    const body = route.request().postData() ?? "";
    const publicId = /name="public_id"\r\n\r\n([^\r\n]+)/.exec(body)?.[1];
    if (!publicId) return route.fulfill({ status: 400, body: "no public_id" });
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ public_id: publicId }),
    });
  });
  await page.route("https://res.cloudinary.com/**", (route) =>
    route.fulfill({ path: PHOTO, contentType: "image/png" }),
  );
};

const shot = async (
  page: Page,
  testInfo: TestInfo,
  view: string,
  step: string,
) => {
  const file = path.join(SHOTS, `onboarding-${view}-${step}.png`);
  // Let the step transition finish; a sticky footer is only honest in a real
  // viewport, so mobile shots are taken scrolled to the bottom, not fullPage.
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const body = await page.screenshot({
    path: file,
    fullPage: view === "desktop",
  });
  await testInfo.attach(`${view}-${step}`, { body, contentType: "image/png" });
};

for (const { name, size } of VIEWPORTS) {
  test.describe(`onboarding (${name})`, () => {
    test.use({ viewport: size });

    test("completes the 3 steps and lands on Tu agenda", async ({
      page,
    }, testInfo) => {
      const problems: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") problems.push(`console: ${m.text()}`);
      });
      page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

      await resetUserData(requireE2EUserId());
      await stubCloudinary(page);
      await signInAsE2EUser(page);
      await page.goto("/agenda", { waitUntil: "commit" });

      const next = page.getByRole("button", { name: "Siguiente" });

      // Step 1: validation, photo, name -> slug
      await expect(
        page.getByRole("heading", { name: "Tu perfil" }),
      ).toBeVisible();
      await shot(page, testInfo, name, "1-empty");
      await next.click();
      await expect(page.getByText("Ingresá tu nombre")).toBeVisible();

      await page.getByLabel("Subí tu foto").setInputFiles(PHOTO);
      await expect(page.getByRole("status")).toBeHidden();
      await page.getByLabel("Tu nombre").fill("Manuel Pérez");
      await expect(page.getByLabel("Tu link")).toHaveValue("manuel-perez");
      await expect(page.getByText("Disponible")).toBeVisible();
      await expect(page.getByText("Ingresá tu nombre")).toBeHidden();
      await expect(page.getByText("Elegí tu link")).toBeHidden();
      // The sticky footer never hides the focused last field.
      await page.getByLabel("Tu link").focus();
      const footer = await next.locator("..").boundingBox();
      const field = await page.getByLabel("Tu link").boundingBox();
      expect(field && footer && field.y + field.height <= footer.y).toBe(true);
      await shot(page, testInfo, name, "1-filled");
      await next.click();

      // Step 2
      await expect(
        page.getByRole("heading", { name: "Contacto y ubicación" }),
      ).toBeVisible();
      await page.getByLabel("WhatsApp").fill("2984 123456");
      await page.getByLabel("Provincia").selectOption("Neuquén");
      await page.getByLabel("Ciudad").fill("Neuquén");
      await page.getByLabel("Dirección donde atendés").fill("Roca 123");
      await shot(page, testInfo, name, "2-contact");

      // Atrás keeps step-1 values
      await page.getByRole("button", { name: "Atrás" }).click();
      await expect(page.getByLabel("Tu nombre")).toHaveValue("Manuel Pérez");
      await expect(page.getByLabel("Tu link")).toHaveValue("manuel-perez");
      await next.click();
      await expect(page.getByLabel("WhatsApp")).toHaveValue("2984 123456");

      await next.click();

      // Step 3: review
      await expect(
        page.getByRole("heading", { name: "Sobre vos" }),
      ).toBeVisible();
      await page
        .getByLabel("Sobre vos (opcional)")
        .fill("Cortes clásicos y barba, con turno.");
      await expect(page.getByText(/\/manuel-perez$/)).toBeVisible();
      await expect(page.getByText("Atiendo en mi domicilio")).toBeVisible();
      await shot(page, testInfo, name, "3-review");

      await page.getByRole("button", { name: "Crear mi cuenta" }).click();

      // Lands on the day agenda
      await expect(
        page.getByRole("heading", { name: "Tu agenda" }),
      ).toBeVisible();
      // The agenda's top bar carries the push state (its label depends on the browser).
      await expect(
        page.getByRole("banner").getByRole("button", { name: /avisos/i }),
      ).toBeVisible();
      await shot(page, testInfo, name, "4-agenda");

      await testInfo.attach("browser-errors", {
        body: problems.join("\n") || "none",
        contentType: "text/plain",
      });
      console.log(
        `[${name}] browser errors:\n${problems.join("\n") || "none"}`,
      );
    });
  });
}
