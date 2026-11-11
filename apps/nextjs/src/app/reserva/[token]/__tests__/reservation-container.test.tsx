import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { savedBookings } from "~/lib/my-bookings";
import { ReservationContainer } from "../_components/reservation-container";

const BA = "America/Argentina/Buenos_Aires";

const api = vi.hoisted(() => ({ get: vi.fn(), cancel: vi.fn() }));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    publicBooking: {
      get: {
        queryOptions: (input: unknown) => ({
          queryKey: ["get", input],
          queryFn: () => api.get(input),
        }),
        pathFilter: () => ({ queryKey: ["get"] }),
      },
      cancel: {
        mutationOptions: (o: object) => ({ mutationFn: api.cancel, ...o }),
      },
    },
  }),
}));

const view = (over: Record<string, unknown> = {}) => ({
  status: "confirmed",
  startsAt: new Date("2026-11-09T13:00:00Z"),
  endsAt: new Date("2026-11-09T13:30:00Z"),
  clientName: "Juan",
  locationName: "Barbería Centro",
  locationAddress: "Roca 123",
  timezone: BA,
  service: { name: "Corte", durationMin: 30, price: 8000 },
  professional: {
    name: "Manuel Pérez",
    slug: "manuel",
    photoPublicId: null,
    whatsapp: "5492984123456",
  },
  canCancel: true,
  ...over,
});

const wrap = (props: { fresh?: boolean } = {}) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ReservationContainer token="tok_123" {...props} />
    </QueryClientProvider>,
  );

describe("reservation container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("remembers an upcoming booking in this browser, for the barber's page", async () => {
    api.get.mockResolvedValue(view());
    wrap();

    await screen.findByText("Tu turno está confirmado");
    expect(savedBookings("manuel")).toEqual([
      { token: "tok_123", slug: "manuel" },
    ]);
  });

  it("does not remember a booking that is no longer upcoming", async () => {
    api.get.mockResolvedValue(view({ status: "cancelled", canCancel: false }));
    wrap();

    await screen.findByText("Turno cancelado");
    expect(savedBookings("manuel")).toEqual([]);
  });

  it("shows the booking in the barber's zone", async () => {
    api.get.mockResolvedValue(view());
    wrap();

    expect(
      await screen.findByText("Tu turno está confirmado"),
    ).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith({ token: "tok_123" });
    expect(
      screen.getByText("Lunes 9 de noviembre · 10:00–10:30"),
    ).toBeVisible();
    expect(screen.getByText("Corte")).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Barbería Centro/ }),
    ).toHaveAttribute("href", expect.stringContaining("google.com/maps"));
  });

  it("right after booking (?nuevo=1) celebrates it, with the WhatsApp nudge, and keeps it on reload", async () => {
    api.get.mockResolvedValue(view());
    wrap({ fresh: true });

    expect(await screen.findByText("¡Listo, Juan!")).toBeInTheDocument();
    expect(
      screen.getByText("Lunes 9 de noviembre · 10:00–10:30"),
    ).toBeVisible();
    const chat = screen.getByRole("link", { name: /Avisale por WhatsApp/ });
    expect(decodeURIComponent(chat.getAttribute("href") ?? "")).toContain(
      "https://wa.me/5492984123456?text=Hola Manuel! Soy Juan, reservé un turno de Corte para el lunes 9 de noviembre a las 10:00",
    );
    expect(
      screen.getByRole("link", { name: "Ver o cancelar mi turno" }),
    ).toHaveAttribute("href", "/reserva/tok_123");
    expect(
      screen.getByRole("link", { name: "Reservar otro turno" }),
    ).toHaveAttribute("href", "/manuel");
  });

  it("does not celebrate a booking that is no longer upcoming, even with ?nuevo=1", async () => {
    api.get.mockResolvedValue(view({ status: "cancelled", canCancel: false }));
    wrap({ fresh: true });

    expect(await screen.findByText("Turno cancelado")).toBeInTheDocument();
    expect(screen.queryByText(/¡Listo/)).toBeNull();
  });

  it("cancels only after an inline confirmation", async () => {
    api.get.mockResolvedValueOnce(view());
    api.cancel.mockResolvedValue(
      view({ status: "cancelled", canCancel: false }),
    );
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Cancelar turno" }),
    );
    expect(api.cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "No, mantenerlo" }));
    expect(
      screen.getByRole("button", { name: "Cancelar turno" }),
    ).toBeVisible();

    api.get.mockResolvedValue(view({ status: "cancelled", canCancel: false }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar turno" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, cancelar" }));

    expect(await screen.findByText("Turno cancelado")).toBeInTheDocument();
    expect(api.cancel.mock.calls[0]?.[0]).toEqual({ token: "tok_123" });
    expect(
      screen.getByRole("link", { name: "Reservar otro turno" }),
    ).toHaveAttribute("href", "/manuel");
    expect(screen.queryByRole("button", { name: "Cancelar turno" })).toBeNull();
  });

  it("a booking that already happened has no cancel button", async () => {
    api.get.mockResolvedValue(view({ canCancel: false }));
    wrap();
    expect(await screen.findByText("Este turno ya pasó")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar turno" })).toBeNull();
  });

  it("shows the server's refusal when cancelling fails", async () => {
    api.get.mockResolvedValue(view());
    api.cancel.mockRejectedValue(
      Object.assign(new Error("Este turno ya no se puede cancelar"), {
        data: { code: "BAD_REQUEST" },
      }),
    );
    wrap();
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancelar turno" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Sí, cancelar" }));

    expect(
      await screen.findByText("Este turno ya no se puede cancelar"),
    ).toBeInTheDocument();
  });

  it("shows the abuse limit's message when cancelling is refused by it", async () => {
    api.get.mockResolvedValue(view());
    api.cancel.mockRejectedValue(
      Object.assign(
        new Error("Demasiados intentos. Probá de nuevo más tarde."),
        {
          data: { code: "TOO_MANY_REQUESTS" },
        },
      ),
    );
    wrap();
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancelar turno" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Sí, cancelar" }));

    expect(
      await screen.findByText("Demasiados intentos. Probá de nuevo más tarde."),
    ).toBeInTheDocument();
  });

  it("an unknown token says so", async () => {
    api.get.mockRejectedValue(
      Object.assign(new Error("No encontramos este turno"), {
        data: { code: "NOT_FOUND" },
      }),
    );
    wrap();
    expect(
      await screen.findByText("No encontramos este turno"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByText("Revisá que el link esté completo."),
      ).toBeVisible(),
    );
  });

  it("keeps the demo banner, with the way to the panel, on a demo booking", async () => {
    api.get.mockResolvedValue(view({ isDemo: true }));
    wrap({ fresh: true });

    expect(
      await screen.findByRole("link", { name: "Ver el panel del barbero" }),
    ).toHaveAttribute("href", "/probar");
  });

  it("shows no demo banner on a real booking", async () => {
    api.get.mockResolvedValue(view({ isDemo: false }));
    wrap();

    await screen.findByText("Tu turno está confirmado");
    expect(
      screen.queryByRole("link", { name: "Ver el panel del barbero" }),
    ).toBeNull();
  });
});
