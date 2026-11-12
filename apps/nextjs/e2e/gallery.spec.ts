import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import { readGallery, seedGallery, seedOnboardedBarber } from "./helpers/db";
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

test.describe("gallery", () => {
  let userId: string;
  let seeded: string[];

  test.beforeEach(async ({ page }) => {
    userId = requireE2EUserId();
    const folder = `e2e/professionals/${userId}/gallery`;
    seeded = [`${folder}/one`, `${folder}/two`];
    await seedOnboardedBarber(userId);
    await seedGallery(userId, seeded);
    await stubCloudinary(page);
  });

  test("the public page shows the photos under Trabajos", async ({ page }) => {
    await page.goto("/e2e-manuel", { waitUntil: "commit" });

    const strip = page.getByRole("region", { name: "Trabajos" });
    await expect(strip.getByRole("img")).toHaveCount(2);
    await expect(
      strip.getByRole("img", { name: "Trabajo de Manuel Pérez 1" }),
    ).toBeVisible();
  });

  test("the barber uploads and deletes photos from Mi página > Fotos", async ({
    page,
  }) => {
    await signInAsE2EUser(page);
    await page.goto("/agenda", { waitUntil: "commit" });
    await page.getByRole("link", { name: "Mi página", exact: true }).click();
    await page.getByRole("link", { name: /Fotos/ }).click();
    await expect(page).toHaveURL(/\/agenda\/fotos$/);
    await expect(page.getByText("2 de 12")).toBeVisible();

    await page.getByLabel("Agregar foto").setInputFiles(PHOTO);
    await expect(page.getByText("3 de 12")).toBeVisible();
    const afterUpload = await readGallery(userId);
    expect(afterUpload).toHaveLength(3);
    expect(afterUpload.find((id) => !seeded.includes(id))).toMatch(
      new RegExp(`^e2e/professionals/${userId}/gallery/`),
    );

    await page.getByRole("button", { name: "Borrar foto" }).first().click();
    await expect(page.getByText("2 de 12")).toBeVisible();
    expect(await readGallery(userId)).toHaveLength(2);
  });
});
