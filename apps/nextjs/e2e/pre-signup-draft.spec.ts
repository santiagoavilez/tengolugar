import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import { PHOTO, stubCloudinary } from "./helpers/cloudinary";
import { readCatalog, resetUserData } from "./helpers/db";
import { requireE2EUserId } from "./test-config";

test("a draft built before signup becomes the new account's service and hours", async ({
  page,
}) => {
  const userId = requireE2EUserId();
  await resetUserData(userId);
  await stubCloudinary(page);

  // Signed out: build the draft.
  await page.goto("/empezar", { waitUntil: "commit" });
  const next = page.getByRole("button", { name: "Siguiente" });
  await expect(async () => {
    await page.getByLabel("Nombre del negocio o rubro").fill("Estudio Luz");
    await next.click();
    await expect(page.getByLabel("Nombre del servicio")).toBeVisible({
      timeout: 2000,
    });
  }).toPass();
  await page.getByLabel("Nombre del servicio").fill("Manicura");
  await page.getByRole("button", { name: "45 min" }).click();
  await page.getByLabel("Precio (opcional)").fill("9000");
  await next.click();
  await page.getByRole("checkbox", { name: "Lunes" }).check();
  await page.getByRole("checkbox", { name: "Miércoles" }).check();
  await page.getByLabel("Desde").fill("10:00");
  await page.getByLabel("Hasta").fill("18:00");
  await page.getByRole("button", { name: "Ver vista previa" }).click();

  await expect(
    page.getByRole("heading", { name: "Vista previa de tu link" }),
  ).toBeVisible();
  await expect(page.getByText(/\/estudio-luz$/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Crear mi agenda gratis" }),
  ).toHaveAttribute("href", "/sign-in?prueba=1");

  // Sign up, then onboard: the draft name is already there.
  await signInAsE2EUser(page);
  await page.goto("/agenda", { waitUntil: "commit" });
  await expect(page.getByLabel("Tu nombre")).toHaveValue("Estudio Luz");
  await expect(page.getByLabel("Tu link")).toHaveValue("estudio-luz");
  await page.getByLabel("Subí tu foto").setInputFiles(PHOTO);
  await expect(page.getByRole("status")).toBeHidden();
  await next.click();
  await page.getByLabel("WhatsApp").fill("2984 123456");
  await page.getByLabel("Provincia").selectOption("Neuquén");
  await page.getByLabel("Ciudad").fill("Neuquén");
  await page.getByLabel("Dirección donde atendés").fill("Roca 123");
  await next.click();
  await page.getByRole("button", { name: "Crear mi cuenta" }).click();

  await expect(page.getByRole("heading", { name: "Tu agenda" })).toBeVisible();
  await expect(
    page.getByText("Ya cargamos tu servicio y tus horarios"),
  ).toBeVisible();
  expect(await readCatalog(userId)).toEqual({
    services: [{ name: "Manicura", duration_min: 45, price: 9000 }],
    hours: [
      { day_of_week: 1, start_minute: 600, end_minute: 1080 },
      { day_of_week: 3, start_minute: 600, end_minute: 1080 },
    ],
  });
  expect(
    await page.evaluate(() => localStorage.getItem("tl_onboarding_draft_v1")),
  ).toBeNull();
});
