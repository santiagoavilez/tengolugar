// Captures the landing's phone screenshots from the live demo, so the mockups
// show the real app. It books a few fictional clients for tomorrow first, so
// the agenda and the notifications have something to show. Run it with the app
// up and the demo seeded (README "Live demo"), then commit the PNGs:
//   node scripts/capture-landing-shots.mjs [baseUrl] [--shots-only]
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const base =
  process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000";
/** @param {string} name */
const out = (name) =>
  fileURLToPath(new URL(`../public/landing/${name}.png`, import.meta.url));

const CLIENTS = [
  { name: "Juli Ruiz", phone: "1155550103", service: 0, slot: 5 },
  { name: "Mica Gómez", phone: "1155550102", service: 1, slot: 3 },
  { name: "Lucía Pérez", phone: "1155550101", service: 1, slot: 1 },
];

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: "es-AR",
  timezoneId: "America/Argentina/Buenos_Aires",
  permissions: ["notifications"],
});
const page = await context.newPage();

// The demo banner, the Next dev badge and the floating "Instalar app" button
// are not part of a professional's real screens (the button covers the bookings).
/** @param {string} name */
const shot = async (name) => {
  await page.addStyleTag({
    content: "nextjs-portal{display:none!important}",
  });
  const strip = page.getByText(/de demostración/).first();
  if (await strip.count()) await strip.evaluate((el) => el.remove());
  const install = page.getByText("Instalar app");
  if (await install.count())
    await install.evaluate((el) => (el.closest("a,button") ?? el).remove());
  await page.screenshot({ path: out(name) });
};

// Not "networkidle": the map's workers keep blob requests open forever, so
// each step waits for the content it needs instead.
await page.goto(`${base}/demo`);
await page.getByText(/Abierto ahora/).waitFor();
await shot("page");

/** @param {number} service @param {number} slot */
const pickSlot = async (service, slot) => {
  await page.goto(`${base}/demo`);
  await page.getByRole("radio").nth(service).click();
  await page
    .getByRole("group", { name: "Día" })
    .getByRole("button")
    .nth(1)
    .click();
  await page
    .getByRole("button", { name: /^\d{2}:\d{2}$/ })
    .nth(slot)
    .click();
  await page.getByRole("button", { name: /^Continuar/ }).waitFor();
};

await pickSlot(1, 1);
await shot("booking");

// Booking the same clients again over an earlier run can fail: pass
// --shots-only to re-capture without booking.
if (!process.argv.includes("--shots-only"))
  for (const client of CLIENTS) {
    await pickSlot(client.service, client.slot);
    await page.getByRole("button", { name: /^Continuar/ }).click();
    await page.getByLabel("Tu nombre").fill(client.name);
    await page.getByLabel("Tu WhatsApp").fill(client.phone);
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await page.waitForURL("**/reserva/**");
  }

const tomorrow = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
}).format(Date.now() + 24 * 60 * 60 * 1000);

await page.goto(`${base}/probar`);
// A click before hydration does nothing in dev: retry until it navigates.
await expect(async () => {
  await page.getByRole("button", { name: "Entrar al panel" }).click();
  await page.waitForURL("**/agenda**", { timeout: 5_000 });
}).toPass({ timeout: 60_000 });
await page.goto(`${base}/agenda?fecha=${tomorrow}`);
await page.getByText("Lucía Pérez").first().waitFor();
await shot("agenda");

await page.goto(`${base}/agenda/notificaciones`);
await page
  .getByText(/Lucía Pérez/)
  .first()
  .waitFor();
// Headless Chromium always reports notifications as blocked: drop that notice.
await page
  .getByText(/Bloqueaste los avisos/)
  .evaluate((el) => (el.closest('[class*="border"]') ?? el).remove());
await shot("notifications");

await browser.close();
