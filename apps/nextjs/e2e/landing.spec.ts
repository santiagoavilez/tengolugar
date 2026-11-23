import { expect, test } from "@playwright/test";

// Signed out on purpose: the landing and the legal pages must never ask for a
// login (the middleware is private by default).
test("a visitor reads the landing, the terms and the privacy policy", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Dejá de agendar turnos por WhatsApp",
  );

  await expect(
    page.getByRole("heading", { name: "Precio", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#precios")).toContainText("20.000");
  const accountQuestion = page.locator("#preguntas details").filter({
    has: page.locator("summary", {
      hasText: "¿Mi cliente necesita una cuenta?",
    }),
  });
  await expect(accountQuestion.locator("p")).not.toBeVisible();
  await accountQuestion.locator("summary").click();
  await expect(accountQuestion.locator("p")).toBeVisible();
  await expect(accountQuestion).toContainText("No necesita crear una cuenta");
  await expect(
    page.getByRole("link", { name: "Escribime por WhatsApp" }).last(),
  ).toHaveAttribute("href", /^https:\/\/wa\.me\//);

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

test("the landing fits a narrow phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/", { waitUntil: "load" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

// Crawlers carry no session: the sitemap and robots.txt must answer them.
test("a crawler reads robots.txt and the sitemap without signing in", async ({
  request,
}) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("/sitemap.xml");

  const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 });
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("<urlset");
});
