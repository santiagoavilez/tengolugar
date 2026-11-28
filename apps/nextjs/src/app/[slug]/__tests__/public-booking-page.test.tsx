import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import BarberPage from "../page";

const profile = vi.hoisted(() => vi.fn());

vi.mock("@acme/api", () => ({
  createCaller: () => ({ publicBooking: { profile } }),
  createTRPCClerkContext: () => Promise.resolve({}),
}));
vi.mock("~/env", () => ({ env: {} }));
vi.mock("../_components/booking-flow", () => ({
  BookingFlow: () => null,
}));
vi.mock("../_components/my-bookings", () => ({
  MyBookings: () => null,
}));

it.each([true, false])(
  "only shows the demo navigation if the server profile marks it as demo (%s)",
  async (isDemo) => {
    profile.mockResolvedValue({
      isDemo,
      name: "Vicky Ferreyra",
      slug: "demo",
      timezone: "America/Argentina/Buenos_Aires",
      status: { open: false, opensAt: null },
      available: true,
      services: [],
      photos: [],
      hours: [],
    });

    render(
      await BarberPage({
        params: Promise.resolve({ slug: "demo" }),
        searchParams: Promise.resolve({}),
      }),
    );

    const bar = screen.queryByRole("navigation", { name: "Demo" });
    if (isDemo) expect(bar).toBeVisible();
    else expect(bar).not.toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: "Elegir día y hora" }),
    ).toHaveAttribute("href", "#reservar");
  },
);
