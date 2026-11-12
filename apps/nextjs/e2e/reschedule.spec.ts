import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import {
  readBooking,
  seedAppointment,
  seedOnboardedBarber,
  seedService,
  seedWeeklySchedule,
} from "./helpers/db";
import { requireE2EUserId } from "./test-config";

// Bookings are seeded, not booked through the page: the public create is
// limited to 5 per IP per hour and the rest of the suite already uses them.

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
// Today in Buenos Aires (UTC-3, no DST): the barber's zone, not the runner's.
const todayBA = () =>
  new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const chipName = (date: string) =>
  `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${Number(date.slice(8))}`;
// Buenos Aires wall clock -> ISO instant.
const baInstant = (date: string, hhmm: string) => `${date}T${hhmm}:00-03:00`;

const seedBooking = async (startsAt: string, endsAt: string) => {
  const userId = requireE2EUserId();
  const token = randomBytes(32).toString("base64url");
  const id = await seedAppointment(userId, {
    startsAt,
    endsAt,
    createdAt: new Date(Date.now() - 86_400_000).toISOString(),
    clientName: "Juan",
    clientPhone: "5492984111222",
    accessToken: token,
  });
  return { id, token };
};

const seedBarber = async () => {
  const userId = requireE2EUserId();
  await seedOnboardedBarber(userId);
  await seedService(userId, { name: "Corte", durationMin: 30, price: 8000 });
  await seedWeeklySchedule(userId);
};

// A tap right after `goto(..., "commit")` can land before hydration.
const tapUntil = (page: Page, name: string, shown: () => Promise<void>) =>
  expect(async () => {
    await page.getByRole("button", { name }).first().click();
    await shown();
  }).toPass({ timeout: 15_000 });

test.describe("reschedule and cancellation window", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the client moves the booking to another day from the private link", async ({
    page,
  }) => {
    await seedBarber();
    const day = addDays(todayBA(), 3);
    const next = addDays(todayBA(), 4);
    const old = await seedBooking(
      baInstant(day, "10:00"),
      baInstant(day, "10:30"),
    );

    await page.goto(`/reserva/${old.token}`, { waitUntil: "commit" });
    await expect(
      page.getByRole("heading", { name: "Tu turno está confirmado" }),
    ).toBeVisible();
    await tapUntil(page, "Reprogramar", () =>
      expect(page.getByText("Elegí el nuevo día y horario")).toBeVisible({
        timeout: 2_000,
      }),
    );
    await page.getByRole("button", { name: chipName(next) }).click();
    await page.getByRole("button", { name: "11:00" }).click();
    await page.getByRole("button", { name: /Confirmar cambio/ }).click();

    // Same link, new time; the old booking is cancelled by the client.
    await expect(page.getByText("11:00–11:30")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reprogramar" }),
    ).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/reserva/${old.token}$`));
    expect(await readBooking(old.id)).toMatchObject({ status: "cancelled" });
  });

  test("the barber sets a window; inside it the client can no longer cancel or reschedule", async ({
    page,
    browser,
  }) => {
    await seedBarber();
    // Five hours ahead: outside no window, inside a 24-hour one.
    const start = new Date(Date.now() + 5 * 3_600_000);
    const booking = await seedBooking(
      start.toISOString(),
      new Date(start.getTime() + 30 * 60_000).toISOString(),
    );

    const context = await browser.newContext({
      baseURL: page.context().pages()[0]?.url().startsWith("http")
        ? undefined
        : undefined,
    });
    await context.close();

    // The barber, in their own signed-in context.
    await signInAsE2EUser(page);
    await page.goto("/agenda/horarios", { waitUntil: "commit" });
    const select = page.getByLabel("Plazo para cancelar o reprogramar");
    await expect(select).toBeVisible();
    await select.selectOption("24");
    await expect(page.getByText("Plazo guardado")).toBeVisible();
    await expect(
      page.getByText(
        "Tus clientes pueden cancelar o reprogramar desde su link hasta 24 h antes del turno.",
      ),
    ).toBeVisible();

    // The client's link (any session: the token is the only key).
    await page.goto(`/reserva/${booking.token}`, { waitUntil: "commit" });
    await expect(
      page.getByRole("heading", { name: "Tu turno está confirmado" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        /Podés cancelar o reprogramar hasta 24 h antes del turno\. Ya pasó ese plazo/,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Cancelar turno" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reprogramar" })).toHaveCount(
      0,
    );
    expect(await readBooking(booking.id)).toMatchObject({
      status: "confirmed",
    });
  });
});
