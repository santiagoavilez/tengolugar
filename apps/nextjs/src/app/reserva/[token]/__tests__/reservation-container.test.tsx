import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { savedBookings } from "~/lib/my-bookings";
import { timeOf } from "~/lib/schedule-exceptions";
import { ReservationContainer } from "../_components/reservation-container";

const BA = "America/Argentina/Buenos_Aires";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  cancel: vi.fn(),
  rescheduleSlots: vi.fn(),
  reschedule: vi.fn(),
}));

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
      rescheduleSlots: {
        queryOptions: (input: unknown) => ({
          queryKey: ["rescheduleSlots", input],
          queryFn: () => api.rescheduleSlots(input),
        }),
        pathFilter: () => ({ queryKey: ["rescheduleSlots"] }),
      },
      reschedule: {
        mutationOptions: (o: object) => ({ mutationFn: api.reschedule, ...o }),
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
  isUpcoming: true,
  canCancel: true,
  canReschedule: true,
  cancellationWindowHours: 0,
  deposit: null,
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
    api.get.mockResolvedValue(
      view({
        status: "cancelled",
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
      }),
    );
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
    api.get.mockResolvedValue(
      view({
        status: "cancelled",
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
      }),
    );
    wrap({ fresh: true });

    expect(await screen.findByText("Turno cancelado")).toBeInTheDocument();
    expect(screen.queryByText(/¡Listo/)).toBeNull();
  });

  it("shows a rejected-deposit cancellation and a manual link to the professional", async () => {
    api.get.mockResolvedValue(
      view({
        status: "cancelled",
        depositRejected: true,
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
      }),
    );
    wrap({ fresh: true });
    expect(
      await screen.findByRole("heading", { name: "Comprobante rechazado" }),
    ).toBeVisible();
    expect(screen.queryByText("Turno cancelado")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Escribir por WhatsApp" }),
    ).toHaveAttribute("href", "https://wa.me/5492984123456");
  });

  it.each([true, false])(
    "shows the deposit instead of confirmation (fresh=%s)",
    async (fresh) => {
      api.get.mockResolvedValue(
        view({
          status: "pending_deposit",
          deposit: {
            amount: 5000,
            alias: "manuel.turnos",
            holdExpiresAt: new Date(Date.now() + 120_000),
            proofUploaded: false,
            serverNow: new Date(),
          },
        }),
      );
      wrap({ fresh });

      expect(await screen.findByText("Seña pendiente")).toBeVisible();
      expect(
        screen.getByText("Guardá este link para ver tu reserva"),
      ).toBeVisible();
      expect(screen.getByText("manuel.turnos")).toBeVisible();
      expect(
        screen.getByRole("button", { name: "Copiar alias" }),
      ).toBeEnabled();
      expect(
        screen.getByLabelText("Comprobante de la transferencia"),
      ).toBeEnabled();
      expect(screen.queryByText(/está confirmado/i)).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Avisale por WhatsApp" }),
      ).not.toBeInTheDocument();
      expect(api.get).toHaveBeenCalledWith({ token: "tok_123" });
    },
  );

  it("shows the uploaded receipt state after reopening the booking", async () => {
    api.get.mockResolvedValue(
      view({
        status: "pending_deposit",
        hasDepositProof: true,
        deposit: {
          amount: 5000,
          alias: "manuel.turnos",
          holdExpiresAt: null,
          proofUploaded: true,
          serverNow: new Date(),
        },
      }),
    );
    wrap();

    expect(
      await screen.findByText(
        "Recibimos tu comprobante, el profesional lo va a revisar",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Comprobante de la transferencia"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/está confirmado/i)).not.toBeInTheDocument();
    const receipt = screen.getByRole("link", { name: "Ver comprobante" });
    expect(receipt).toHaveAttribute(
      "href",
      "/api/deposit-proof/client?token=tok_123",
    );
    expect(receipt).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it.each([undefined, "reactivated"])(
    "lets the client change an upcoming pending receipt (late outcome: %s)",
    async (lateDeposit) => {
      api.get.mockResolvedValue(
        view({
          status: "pending_deposit",
          hasDepositProof: true,
          lateDeposit,
          deposit: {
            amount: 5000,
            alias: null,
            holdExpiresAt: null,
            proofUploaded: true,
            serverNow: new Date(),
          },
        }),
      );
      wrap();

      fireEvent.click(
        await screen.findByRole("button", { name: "Cambiar comprobante" }),
      );
      expect(
        screen.getByLabelText("Comprobante de la transferencia"),
      ).toBeVisible();
      expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    },
  );

  it("shows neutral follow-up copy for a receipt saved without reactivation", async () => {
    api.get.mockResolvedValue(
      view({
        status: "expired",
        isUpcoming: false,
        depositExpired: true,
        lateDeposit: "follow_up",
        hasDepositProof: true,
      }),
    );
    wrap();

    expect(await screen.findByText(/para que revise la seña/i)).toBeVisible();
    expect(
      screen.queryByText(/el lugar ya fue tomado/i),
    ).not.toBeInTheDocument();
  });

  it.each(["cancelled", "expired"])(
    "shows a released slot after hold expiry (status=%s)",
    async (status) => {
      api.get.mockResolvedValue(
        view({
          status,
          depositExpired: true,
          deposit: null,
          isUpcoming: false,
          canCancel: false,
          canReschedule: false,
        }),
      );
      wrap({ fresh: true });

      expect(
        await screen.findByText(
          "Se liberó tu reserva porque no recibimos la seña. Si ya transferiste, subí el comprobante acá.",
        ),
      ).toBeVisible();
      expect(
        screen.queryByLabelText("Comprobante de la transferencia"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Copiar alias" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Reservar otro turno" }),
      ).toHaveAttribute("href", "/manuel");
    },
  );

  it("keeps the upload open when only the device clock says the hold elapsed", async () => {
    api.get.mockResolvedValue(
      view({
        status: "pending_deposit",
        deposit: {
          amount: 5000,
          alias: "manuel.turnos",
          holdExpiresAt: new Date(Date.now() - 1000),
          proofUploaded: false,
          serverNow: new Date(),
        },
      }),
    );
    wrap({ fresh: true });

    expect(
      await screen.findByLabelText("Comprobante de la transferencia"),
    ).toBeVisible();
  });

  it("offers upload but not payment instructions for an expired hold before the appointment", async () => {
    api.get.mockResolvedValue(
      view({
        status: "expired",
        depositExpired: true,
        lateDeposit: "upload",
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
        deposit: {
          amount: 5000,
          alias: "privado.alias",
          holdExpiresAt: new Date(Date.now() - 1000),
          proofUploaded: false,
          serverNow: new Date(),
        },
      }),
    );
    wrap();
    expect(
      await screen.findByLabelText("Comprobante de la transferencia"),
    ).toBeEnabled();
    expect(screen.queryByText("privado.alias")).not.toBeInTheDocument();
  });

  it("shows the stored late outcome and business WhatsApp for a taken slot", async () => {
    api.get.mockResolvedValue(
      view({
        status: "expired",
        depositExpired: true,
        lateDeposit: "taken",
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
      }),
    );
    wrap();
    expect(
      await screen.findByText(
        "El lugar ya fue tomado. Le avisamos a Barbería Centro para que te devuelva la seña o te ofrezca otro horario.",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Escribir por WhatsApp" }),
    ).toHaveAttribute("href", "https://wa.me/5492984123456");
    expect(
      screen.queryByLabelText("Comprobante de la transferencia"),
    ).not.toBeInTheDocument();
  });

  it("shows a taken outcome and hides stale fresh actions before the refresh completes", async () => {
    api.get.mockResolvedValue(
      view({
        status: "pending_deposit",
        deposit: {
          amount: 5000,
          alias: "ana",
          holdExpiresAt: new Date(Date.now() + 120_000),
          proofUploaded: false,
          serverNow: new Date(),
        },
      }),
    );
    const revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = vi.fn().mockReturnValue("blob:receipt");
        static revokeObjectURL = revokeObjectURL;
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ ok: true, outcome: "taken" })),
    );
    try {
      wrap({ fresh: true });
      fireEvent.change(
        await screen.findByLabelText("Comprobante de la transferencia"),
        {
          target: {
            files: [new File(["proof"], "proof.png", { type: "image/png" })],
          },
        },
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Enviar comprobante" }),
      );
      // Upload, outcome and refetch chain past the 1 s default under full-suite load.
      expect(
        await screen.findByRole(
          "link",
          { name: "Escribir por WhatsApp" },
          { timeout: 5_000 },
        ),
      ).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "Cancelar turno" }),
      ).not.toBeInTheDocument();
      // The link renders in the commit whose passive cleanup frees the preview;
      // unstubbing URL before that cleanup runs makes it hit jsdom's URL.
      await waitFor(() =>
        expect(revokeObjectURL).toHaveBeenCalledWith("blob:receipt"),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("explains that an expired hold no longer accepts receipts at the appointment start", async () => {
    api.get.mockResolvedValue(
      view({
        status: "expired",
        depositExpired: true,
        lateDeposit: "closed",
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
      }),
    );
    wrap();
    expect(
      await screen.findByText("El turno ya empezó y no admite comprobantes."),
    ).toBeVisible();
    expect(
      screen.queryByLabelText("Comprobante de la transferencia"),
    ).not.toBeInTheDocument();
  });

  it("polls only while visible, retains the last state on error, then shows a confirmed deposit", async () => {
    vi.useFakeTimers();
    focusManager.setFocused(true);
    api.get
      .mockResolvedValueOnce(view({ status: "pending_deposit" }))
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValue(view());
    const mounted = wrap();
    try {
      const advance = (ms: number) =>
        act(async () => vi.advanceTimersByTimeAsync(ms));
      await advance(50);
      expect(screen.getByText("Seña pendiente")).toBeVisible();
      await advance(30_000);
      expect(api.get).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Seña pendiente")).toBeVisible();

      focusManager.setFocused(false);
      await advance(30_000);
      expect(api.get).toHaveBeenCalledTimes(2);

      focusManager.setFocused(true);
      await advance(30_000);
      expect(screen.getByText("Tu turno está confirmado")).toBeVisible();
    } finally {
      mounted.unmount();
      focusManager.setFocused(undefined);
      vi.useRealTimers();
    }
  });

  it("hides the booking and stops polling when a later poll says NOT_FOUND", async () => {
    vi.useFakeTimers();
    focusManager.setFocused(true);
    api.get.mockResolvedValueOnce(view()).mockRejectedValue(
      Object.assign(new Error("No encontramos este turno"), {
        data: { code: "NOT_FOUND" },
      }),
    );
    const mounted = wrap();
    try {
      const advance = (ms: number) =>
        act(async () => vi.advanceTimersByTimeAsync(ms));
      await advance(50);
      expect(screen.getByText("Tu turno está confirmado")).toBeVisible();
      await advance(30_000);
      expect(api.get).toHaveBeenCalledTimes(2);
      expect(screen.getByText("No encontramos este turno")).toBeVisible();
      expect(screen.queryByText("Tu turno está confirmado")).toBeNull();
      await advance(90_000);
      expect(api.get).toHaveBeenCalledTimes(2);
    } finally {
      mounted.unmount();
      focusManager.setFocused(undefined);
      vi.useRealTimers();
    }
  });

  it("cancels only after an inline confirmation", async () => {
    api.get.mockResolvedValueOnce(view());
    api.cancel.mockResolvedValue(
      view({
        status: "cancelled",
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
      }),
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

    api.get.mockResolvedValue(
      view({
        status: "cancelled",
        isUpcoming: false,
        canCancel: false,
        canReschedule: false,
      }),
    );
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
    api.get.mockResolvedValue(
      view({ isUpcoming: false, canCancel: false, canReschedule: false }),
    );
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

  it("offers the free trial and return link after a demo booking", async () => {
    api.get.mockResolvedValue(view({ isDemo: true }));
    wrap({ fresh: true });

    expect(
      await screen.findByRole("heading", {
        name: "Así lo vive tu clienta. ¿Armás la tuya?",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Crear mi agenda gratis" }),
    ).toHaveAttribute("href", "/sign-in?prueba=1");
    expect(
      screen.getByRole("link", { name: "Volver al inicio" }),
    ).toHaveAttribute("href", "/#demo");
    expect(
      screen.getByRole("link", { name: "Ver o cancelar mi turno" }),
    ).toHaveAttribute("href", "/reserva/tok_123");
    expect(
      screen.getByRole("link", { name: "Ver el panel del profesional" }),
    ).toHaveAttribute("href", "/probar");
  });

  it("shows no demo content on a real confirmation", async () => {
    api.get.mockResolvedValue(view({ isDemo: false }));
    wrap({ fresh: true });

    await screen.findByText("¡Listo, Juan!");
    expect(
      screen.queryByRole("link", { name: "Ver el panel del profesional" }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Crear mi agenda gratis" }),
    ).toBeNull();
  });

  it("does not show the closing screen when a demo booking is reopened", async () => {
    api.get.mockResolvedValue(view({ isDemo: true }));
    wrap();

    await screen.findByText("Tu turno está confirmado");
    expect(screen.queryByText(/Así lo vive tu clienta/)).toBeNull();
  });

  it("does not show the closing screen on a cancelled demo booking", async () => {
    api.get.mockResolvedValue(
      view({ isDemo: true, status: "cancelled", isUpcoming: false }),
    );
    wrap({ fresh: true });

    await screen.findByText("Turno cancelado");
    expect(screen.queryByText(/Así lo vive tu clienta/)).toBeNull();
  });

  it("inside the barber's window keeps the booking confirmed, explains why, and offers no changes", async () => {
    api.get.mockResolvedValue(
      view({
        canCancel: false,
        canReschedule: false,
        cancellationWindowHours: 24,
      }),
    );
    wrap();

    expect(await screen.findByText("Tu turno está confirmado")).toBeVisible();
    expect(
      screen.getByText(
        /Podés cancelar o reprogramar hasta 24 h antes del turno/,
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cancelar turno" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reprogramar" })).toBeNull();
    expect(savedBookings("manuel")).toEqual([
      { token: "tok_123", slug: "manuel" },
    ]);
  });

  it("tells the window while the booking can still be changed", async () => {
    api.get.mockResolvedValue(view({ cancellationWindowHours: 12 }));
    wrap();

    expect(
      await screen.findByText(
        "Podés cancelar o reprogramar hasta 12 h antes del turno.",
      ),
    ).toBeVisible();
  });

  it("reschedules to a time picked from the free slots of the same service", async () => {
    const next = new Date("2026-11-09T14:00:00Z");
    api.get.mockResolvedValue(view());
    api.rescheduleSlots.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      slots: [{ startsAt: next, endsAt: new Date("2026-11-09T14:30:00Z") }],
    });
    api.reschedule.mockResolvedValue({
      accessToken: "tok_123",
      startsAt: next,
    });
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Reprogramar" }));
    fireEvent.click(await screen.findByRole("button", { name: "11:00" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirmar cambio/ }));

    await waitFor(() =>
      expect(api.reschedule.mock.calls[0]?.[0]).toEqual({
        token: "tok_123",
        startsAt: next,
      }),
    );
    expect(api.rescheduleSlots).toHaveBeenCalledWith(
      expect.objectContaining({ token: "tok_123" }),
    );
  });

  it("shows the server's message when the new time was taken meanwhile", async () => {
    const next = new Date("2026-11-09T14:00:00Z");
    api.get.mockResolvedValue(view());
    api.rescheduleSlots.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      slots: [{ startsAt: next, endsAt: new Date("2026-11-09T14:30:00Z") }],
    });
    api.reschedule.mockRejectedValue(
      Object.assign(new Error("Ese horario se acaba de ocupar. Elegí otro."), {
        data: { code: "CONFLICT" },
      }),
    );
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Reprogramar" }));
    fireEvent.click(await screen.findByRole("button", { name: "11:00" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirmar cambio/ }));

    expect(
      await screen.findByText("Ese horario se acaba de ocupar. Elegí otro."),
    ).toBeVisible();
  });

  it("warns before moving into the barber's window, where it could not be changed again", async () => {
    const HOUR = 3_600_000;
    // Relative to the real clock: the page compares against "now".
    const soon = new Date(Date.now() + 2 * HOUR);
    const later = new Date(Date.now() + 73.5 * HOUR);
    api.get.mockResolvedValue(view({ cancellationWindowHours: 24 }));
    api.rescheduleSlots.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      slots: [
        { startsAt: soon, endsAt: new Date(soon.getTime() + HOUR / 2) },
        { startsAt: later, endsAt: new Date(later.getTime() + HOUR / 2) },
      ],
    });
    wrap();
    const warning =
      "Este horario está a menos de 24 h: después no vas a poder cambiarlo ni cancelarlo desde el link.";

    fireEvent.click(await screen.findByRole("button", { name: "Reprogramar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: timeOf(soon, BA) }),
    );
    expect(screen.getByText(warning)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: timeOf(later, BA) }));
    expect(screen.queryByText(warning)).toBeNull();
  });
});
