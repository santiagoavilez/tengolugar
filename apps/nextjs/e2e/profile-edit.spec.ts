import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  readProfile,
  seedOnboardedBarber,
  seedPhoto,
  seedProfileDetails,
} from "./helpers/db";
import { requireE2EUserId } from "./test-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PHOTO = path.join(__dirname, "fixtures", "barber.png");

/** Browser-side Cloudinary only: uploads echo the signed public_id, images are a local fixture. */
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

test.use({ viewport: { width: 390, height: 844 } });

test.describe("profile edit", () => {
  let userId: string;
  let oldPhoto: string;
  const problems: string[] = [];

  test.beforeEach(async ({ page }) => {
    problems.length = 0;
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(`console: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

    userId = requireE2EUserId();
    oldPhoto = `e2e/professionals/${userId}/old`;
    await seedOnboardedBarber(userId);
    await seedProfileDetails(userId, {
      whatsapp: "5492984123456",
      bio: "Cortes clásicos",
      locationName: "Barbería Centro",
      locationAddress: "Roca 123",
    });
    await seedPhoto(userId, oldPhoto);
    await stubCloudinary(page);
    await signInAsE2EUser(page);
    await page.goto("/agenda/perfil", { waitUntil: "commit" });
    await page.getByRole("button", { name: "Editar perfil" }).click();
  });

  test("saves the edited data, keeps the link and shows it on the public page", async ({
    page,
  }) => {
    await expect(page.getByLabel("Tu nombre")).toHaveValue("Manuel Pérez");
    await expect(page.getByLabel("WhatsApp")).toHaveValue("2984123456");
    await expect(page.getByText(/Tu link no se puede cambiar/)).toBeVisible();

    // Invalid input is caught before reaching the server.
    await page.getByLabel("Tu nombre").fill("");
    await page.getByLabel("WhatsApp").fill("123");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Ingresá tu nombre")).toBeVisible();
    await expect(page.getByText(/Escribí tu número sin el 0/)).toBeVisible();

    await expect(page.getByText("Ingresá tu ciudad")).toBeVisible();
    await page.getByLabel("Provincia").selectOption("Río Negro");
    await page.getByLabel("Ciudad").fill("General Roca");
    await page.getByLabel("Tu nombre").fill("Manu Pérez");
    await page.getByLabel("WhatsApp").fill("299 4000000");
    await page.getByLabel("Nombre del local (opcional)").fill("");
    await page.getByLabel("Sobre vos (opcional)").fill("");
    await page.getByRole("button", { name: "Guardar cambios" }).click();

    await expect(page.getByText("Perfil actualizado")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Manu Pérez" }),
    ).toBeVisible();
    await expect(page.getByText("Atendés en tu domicilio")).toBeVisible();

    expect(await readProfile(userId)).toMatchObject({
      account_name: "Manu Pérez",
      city: "General Roca",
      province: "Río Negro",
      name: "Manu Pérez",
      whatsapp: "5492994000000",
      location_name: null,
      location_address: "Roca 123",
      bio: null,
      slug: "e2e-manuel",
      photo_public_id: oldPhoto,
    });

    // Survives a reload (server state, not just the cache).
    await page.reload({ waitUntil: "commit" });
    await expect(
      page.getByRole("heading", { name: "Manu Pérez" }),
    ).toBeVisible();

    await page.goto("/e2e-manuel", { waitUntil: "commit" });
    await expect(page.getByText("Manu Pérez").first()).toBeVisible();

    await expect(
      page.getByText("Roca 123, General Roca, Río Negro"),
    ).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("cancel discards the typed changes", async ({ page }) => {
    await page.getByLabel("Tu nombre").fill("Otro Nombre");
    await page.getByRole("button", { name: "Cancelar" }).click();

    await expect(
      page.getByRole("heading", { name: "Manuel Pérez" }),
    ).toBeVisible();
    expect((await readProfile(userId)).name).toBe("Manuel Pérez");

    await page.getByRole("button", { name: "Editar perfil" }).click();
    await expect(page.getByLabel("Tu nombre")).toHaveValue("Manuel Pérez");
    expect(problems).toEqual([]);
  });

  test("a new photo is saved as soon as it is uploaded, inside the barber's folder", async ({
    page,
  }) => {
    await page.getByLabel(/subí tu foto/i).setInputFiles(PHOTO);

    await expect(page.getByText("Foto actualizada")).toBeVisible();
    const saved = (await readProfile(userId)).photo_public_id;
    expect(saved).not.toBe(oldPhoto);
    expect(saved).toMatch(new RegExp(`^e2e/professionals/${userId}/`));

    // The rest of the profile is untouched by a photo change.
    expect((await readProfile(userId)).name).toBe("Manuel Pérez");
    expect(problems).toEqual([]);
  });

  test("a photo that fails to save is not shown as saved", async ({ page }) => {
    await page.route("**/api/trpc/**", (route) =>
      route.request().url().includes("account.updatePhoto")
        ? route.abort()
        : route.fallback(),
    );

    await page.getByLabel(/subí tu foto/i).setInputFiles(PHOTO);

    await expect(
      page.getByText("No pudimos guardar la foto. Probá de nuevo."),
    ).toBeVisible();
    // Back to the stored photo, not the unsaved local preview.
    await expect(page.getByAltText("Tu foto")).toHaveAttribute(
      "src",
      new RegExp(oldPhoto),
    );
    expect((await readProfile(userId)).photo_public_id).toBe(oldPhoto);
  });
});
