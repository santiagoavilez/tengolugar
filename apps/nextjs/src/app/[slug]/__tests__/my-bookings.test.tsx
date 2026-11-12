import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveBooking, savedBookings } from "~/lib/my-bookings";
import { MyBookings } from "../_components/my-bookings";

const BA = "America/Argentina/Buenos_Aires";

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    publicBooking: {
      get: {
        queryOptions: (input: { token: string }) => ({
          queryKey: ["get", input],
          queryFn: () => api.get(input),
        }),
      },
    },
  }),
}));

const view = (over: Record<string, unknown> = {}) => ({
  status: "confirmed",
  startsAt: new Date("2026-11-09T13:00:00Z"),
  endsAt: new Date("2026-11-09T13:30:00Z"),
  clientName: "Juan",
  locationName: null,
  locationAddress: null,
  timezone: BA,
  service: { name: "Corte", durationMin: 30, price: 8000 },
  professional: { name: "Manuel Pérez", slug: "manuel", whatsapp: null },
  isUpcoming: true,
  canCancel: true,
  canReschedule: true,
  cancellationWindowHours: 0,
  ...over,
});

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MyBookings slug="manuel" />
    </QueryClientProvider>,
  );

describe("my bookings on the barber page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("shows nothing when this browser has no bookings with the barber", () => {
    saveBooking({ token: "x", slug: "otro" });
    const { container } = wrap();
    expect(container).toBeEmptyDOMElement();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("lists the upcoming ones, in the barber's zone, linking to each booking", async () => {
    saveBooking({ token: "tok_1", slug: "manuel" });
    api.get.mockResolvedValue(view());
    wrap();

    expect(
      await screen.findByRole("heading", { name: "Tus turnos" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", {
        name: /Corte.*Lunes 9 de noviembre · 10:00–10:30/,
      }),
    ).toHaveAttribute("href", "/reserva/tok_1");
  });

  it("keeps listing a booking that can no longer be cancelled but has not happened yet", async () => {
    saveBooking({ token: "tok_1", slug: "manuel" });
    api.get.mockResolvedValue(
      view({
        canCancel: false,
        canReschedule: false,
        cancellationWindowHours: 24,
      }),
    );
    wrap();

    expect(await screen.findByRole("link", { name: /Corte/ })).toHaveAttribute(
      "href",
      "/reserva/tok_1",
    );
    expect(savedBookings("manuel")).toEqual([
      { token: "tok_1", slug: "manuel" },
    ]);
  });

  it("drops cancelled, past and unknown bookings from the list and from storage", async () => {
    saveBooking({ token: "gone", slug: "manuel" });
    saveBooking({ token: "past", slug: "manuel" });
    saveBooking({ token: "cancelled", slug: "manuel" });
    api.get.mockImplementation(({ token }: { token: string }) =>
      token === "gone"
        ? Promise.reject(
            Object.assign(new Error("No encontramos este turno"), {
              data: { code: "NOT_FOUND" },
            }),
          )
        : Promise.resolve(
            token === "past"
              ? view({
                  status: "completed",
                  isUpcoming: false,
                  canCancel: false,
                  canReschedule: false,
                })
              : view({
                  status: "cancelled",
                  isUpcoming: false,
                  canCancel: false,
                  canReschedule: false,
                }),
          ),
    );
    const { container } = wrap();

    await waitFor(() => expect(savedBookings("manuel")).toEqual([]));
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps a booking when the server answers without isUpcoming (deploy skew)", async () => {
    saveBooking({ token: "tok_1", slug: "manuel" });
    const { isUpcoming: _omit, ...older } = view();
    api.get.mockResolvedValue(older);
    wrap();

    await waitFor(() => expect(api.get).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(savedBookings("manuel")).toEqual([
      { token: "tok_1", slug: "manuel" },
    ]);
  });

  it("keeps a booking it could not load (network) for next time", async () => {
    saveBooking({ token: "tok_1", slug: "manuel" });
    saveBooking({ token: "gone", slug: "manuel" });
    api.get.mockImplementation(({ token }: { token: string }) =>
      Promise.reject(
        token === "gone"
          ? Object.assign(new Error("No encontramos este turno"), {
              data: { code: "NOT_FOUND" },
            })
          : new Error("Failed to fetch"),
      ),
    );
    wrap();

    // Both loads failed together: once the NOT_FOUND one is forgotten, the
    // network failure has been handled too, and it must have been kept.
    await waitFor(() =>
      expect(savedBookings("manuel")).toEqual([
        { token: "tok_1", slug: "manuel" },
      ]),
    );
  });
});
