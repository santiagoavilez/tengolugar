import { expect, test } from "@playwright/test";

// Signed out on purpose: the landing and the legal pages must never ask for a
// login (the middleware is private by default).
test("a visitor reads the landing, the terms and the privacy policy", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Tu agenda",
  );

  await page.getByRole("link", { name: "Términos" }).click();
  await expect(page).toHaveURL(/\/terminos$/);
  await expect(
    page.getByRole("heading", { name: "Términos y condiciones" }),
  ).toBeVisible();

  await page.goto("/privacidad", { waitUntil: "commit" });
  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(
    page.getByRole("heading", { name: "Política de privacidad" }),
  ).toBeVisible();
});
