import {
  QueryClient,
  QueryClientProvider,
  skipToken,
} from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { savePhoneProof } from "~/lib/phone-proofs";
import { BookingFlow } from "../_components/booking-flow";

const BA = "America/Argentina/Buenos_Aires";
const NOW = new Date("2026-11-09T09:00:00Z");
// Buenos Aires is UTC-3: 12:00Z is 09:00 on the professional's wall clock.
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00Z`);

const api = vi.hoisted(() => ({
  weekSlots: vi.fn(),
  create: vi.fn(),
  requestCode: vi.fn(),
  verifyCode: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
// The waitlist form has its own tests.
vi.mock("../_components/waitlist-join", () => ({
  WaitlistJoin: () => <button type="button">waitlist</button>,
}));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    publicBooking: {
      weekSlots: {
        queryOptions: (input: unknown) =>
          input === skipTokenRef.value
            ? { queryKey: ["weekSlots", "skip"], queryFn: skipTokenRef.value }
            : {
                queryKey: ["weekSlots", input],
                queryFn: () => api.weekSlots(input),
              },
        pathFilter: () => ({ queryKey: ["weekSlots"] }),
      },
      create: {
        mutationOptions: (o: object) => ({ mutationFn: api.create, ...o }),
      },
      requestCode: {
        mutationOptions: (o: object) => ({ mutationFn: api.requestCode, ...o }),
      },
      verifyCode: {
        mutationOptions: (o: object) => ({ mutationFn: api.verifyCode, ...o }),
      },
    },
  }),
}));
const skipTokenRef: { value: unknown } = vi.hoisted(() => ({
  value: undefined,
}));
skipTokenRef.value = skipToken;

const profile = {
  name: "Manuel Pérez",
  slug: "manuel",
  isDemo: false,
  available: true,
  phoneCodeRequired: true,
  photoPublicId: null,
  bio: null,
  whatsapp: "5492984123456",
  locationName: "Barbería Centro",
  city: null,
  province: null,
  locationAddress: "Roca 123",
  timezone: BA,
  services: [
    { id: "s1", name: "Corte", durationMin: 30, price: 8000 },
    { id: "s2", name: "Corte y barba", durationMin: 60, price: 12000 },
  ],
  hours: [],
  photos: [],
  status: { open: false as const, opensAt: null },
};

const wrap = (
  over: Partial<typeof profile> = {},
  preselect: { date: string; time: string } | null = null,
) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <BookingFlow
        profile={{ ...profile, ...over }}
        today="2026-11-09"
        preselect={preselect}
        now={() => NOW}
      />
    </QueryClientProvider>,
  );

const MONDAY = "2026-11-09";
const DATES = [
  "2026-11-09",
  "2026-11-10",
  "2026-11-11",
  "2026-11-12",
  "2026-11-13",
  "2026-11-14",
  "2026-11-15",
];
/** The week of `today`: the given starts (UTC hh:mm) per date, other days closed. */
const weekResult = (open: Record<string, string[]>) => ({
  timezone: BA,
  days: DATES.map((date) => {
    const starts = open[date];
    if (!starts) return { date, status: "closed", slots: [] };
    return {
      date,
      status: starts.length ? "open" : "full",
      slots: starts.map((s) => ({
        startsAt: at(date, s),
        endsAt: new Date(at(date, s).getTime() + 30 * 60_000),
      })),
    };
  }),
});
const TWO_DAYS = weekResult({
  "2026-11-09": ["12:00", "12:30", "17:00"],
  "2026-11-10": ["12:00", "12:30", "17:00"],
});

describe("booking flow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    savePhoneProof({
      slug: "manuel",
      phone: "5492984111222",
      token: "p".repeat(43),
      expiresAt: NOW.getTime() + 86_400_000,
    });
    api.requestCode.mockResolvedValue({
      codeRequired: true,
      expiresAt: new Date(NOW.getTime() + 600_000),
    });
    api.verifyCode.mockResolvedValue({
      proofToken: "v".repeat(43),
      expiresAt: new Date(NOW.getTime() + 90 * 86_400_000),
    });
    // jsdom has no layout: the flow scrolls the form into view.
    Element.prototype.scrollIntoView = vi.fn();
    api.weekSlots.mockResolvedValue(TWO_DAYS);
  });

  it("offers the business WhatsApp when the API refuses a near-term deposit booking", async () => {
    const message =
      "Este turno es muy pronto para reservar online, escribile directamente a Barbería Centro";
    api.weekSlots.mockResolvedValue(TWO_DAYS);
    api.create.mockRejectedValue(
      Object.assign(new Error(message), {
        data: { code: "UNPROCESSABLE_CONTENT" },
      }),
    );
    wrap({ phoneCodeRequired: false, whatsapp: "2984 123456" });
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juli" },
    });
    fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
      target: { value: "5492984111222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(
      screen.getByRole("link", { name: "Escribir por WhatsApp" }),
    ).toHaveAttribute("href", "https://wa.me/5492984123456");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("starts with the services only; choosing one opens the day and time sheet", async () => {
    wrap();

    expect(screen.getByRole("radio", { name: /Corte y barba/ })).toBeVisible();
    expect(screen.getByText("$ 8.000")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.weekSlots).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: /Corte y barba/ }));

    expect(
      await screen.findByRole("dialog", { name: "¿Cuándo venís?" }),
    ).toBeVisible();
    expect(api.weekSlots).toHaveBeenCalledWith({
      slug: "manuel",
      serviceId: "s2",
      weekStart: MONDAY,
    });
  });

  it("preselects the service when the barber offers just one, without opening the sheet", async () => {
    wrap({ services: profile.services.slice(0, 1) });
    expect(screen.getByRole("radio", { name: /Corte/ })).toBeChecked();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(api.weekSlots).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("radio", { name: /Corte/ }));
    expect(
      await screen.findByRole("dialog", { name: "¿Cuándo venís?" }),
    ).toBeVisible();
    expect(api.weekSlots).toHaveBeenCalledWith(
      expect.objectContaining({ serviceId: "s1" }),
    );
  });

  it("shows the week's free times in the professional's zone and moves between weeks", async () => {
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));

    expect(
      await screen.findByRole("button", { name: "Hoy 09:00" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Mañana 14:00" })).toBeVisible();
    expect(screen.getByText("Semana del 9 al 15 de noviembre")).toBeVisible();
    expect(screen.getAllByText("No atiende")).toHaveLength(5);
    expect(
      screen.getByRole("button", { name: "Semana anterior" }),
    ).toBeDisabled();

    api.weekSlots.mockResolvedValue(weekResult({}));
    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));

    expect(
      await screen.findByText("Semana del 16 al 22 de noviembre"),
    ).toBeVisible();
    expect(api.weekSlots).toHaveBeenLastCalledWith({
      slug: "manuel",
      serviceId: "s1",
      weekStart: "2026-11-16",
    });
  });

  it("books: validates the form, sends the normalized request and opens the booking's own page", async () => {
    api.create.mockResolvedValue({
      accessToken: "tok_123",
      startsAt: at(MONDAY, "12:30"),
      endsAt: at(MONDAY, "13:00"),
      serviceName: "Corte",
    });
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:30" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Continuar · Hoy 09:30" }),
    );
    expect(screen.getByRole("dialog", { name: "Tus datos" })).toBeVisible();

    expect(
      screen.getByText("Corte · Lunes 9 de noviembre · 09:30–10:00"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));
    expect(await screen.findByText("Ingresá tu nombre")).toBeInTheDocument();
    expect(api.create).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juan" },
    });
    fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
      target: { value: "2984 111222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));

    // The confirmation lives on the booking's page, so a reload keeps it.
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith("/reserva/tok_123?nuevo=1"),
    );
    // Until the page changes, a second tap must not book again.
    expect(screen.getByRole("button", { name: "Reservando…" })).toBeDisabled();
    expect(api.create.mock.calls[0]?.[0]).toEqual({
      slug: "manuel",
      serviceId: "s1",
      startsAt: at(MONDAY, "12:30"),
      clientName: "Juan",
      clientPhone: "5492984111222",
      proofToken: "p".repeat(43),
    });
    expect(api.requestCode).not.toHaveBeenCalled();
  });

  const submitDetails = async () => {
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juan" },
    });
    fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
      target: { value: "2984 111222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));
  };

  it("books straight away when the server says no code is needed anymore (messages ran out)", async () => {
    localStorage.clear();
    api.requestCode.mockResolvedValue({ codeRequired: false });
    api.create.mockResolvedValue({ accessToken: "new-token" });
    wrap();
    await submitDetails();

    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.create.mock.calls[0]?.[0]).toMatchObject({
      clientPhone: "5492984111222",
      proofToken: undefined,
    });
    expect(screen.queryByText("Te mandamos un código por WhatsApp")).toBeNull();
  });

  it("books on resend when the server no longer needs a code, instead of leaving the client on the code form", async () => {
    localStorage.clear();
    api.create.mockResolvedValue({ accessToken: "new-token" });
    wrap();
    await submitDetails();
    expect(
      await screen.findByText("Te mandamos un código por WhatsApp"),
    ).toBeVisible();

    // The plan's messages ran out while the client waited for the code.
    api.requestCode.mockResolvedValue({ codeRequired: false });
    fireEvent.click(screen.getByRole("button", { name: "Reenviar código" }));

    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.create.mock.calls[0]?.[0]).toMatchObject({
      clientName: "Juan",
      clientPhone: "5492984111222",
      proofToken: undefined,
    });
  });

  it("asks for a six-digit WhatsApp code before creating, resends and remembers the proof", async () => {
    localStorage.clear();
    api.create.mockResolvedValue({ accessToken: "new-token" });
    wrap();
    await submitDetails();
    expect(
      await screen.findByText("Te mandamos un código por WhatsApp"),
    ).toBeVisible();
    expect(api.create).not.toHaveBeenCalled();
    expect(api.requestCode.mock.calls[0]?.[0]).toEqual({
      slug: "manuel",
      clientPhone: "5492984111222",
    });
    fireEvent.click(screen.getByRole("button", { name: "Reenviar código" }));
    await waitFor(() => expect(api.requestCode).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText("Código de WhatsApp"), {
      target: { value: "123456" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Verificar y confirmar turno" }),
    );
    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.create.mock.calls[0]?.[0]).toMatchObject({
      proofToken: "v".repeat(43),
      clientPhone: "5492984111222",
    });
    expect(localStorage.getItem("turno:phone-proofs")).toContain(
      "v".repeat(43),
    );
  });

  it.each([
    "El código es incorrecto",
    "El código venció",
    "Llegaste al máximo de intentos",
  ])("shows the code refusal: %s", async (message) => {
    localStorage.clear();
    api.verifyCode.mockRejectedValue(
      Object.assign(new Error(message), { data: { code: "BAD_REQUEST" } }),
    );
    wrap();
    await submitDetails();
    fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
      target: { value: "123456" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Verificar y confirmar turno" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(api.create).not.toHaveBeenCalled();
  });

  it("shows request failures and retries without holding a slot", async () => {
    localStorage.clear();
    api.requestCode.mockRejectedValueOnce(
      Object.assign(new Error("No pudimos enviar el código por WhatsApp."), {
        data: { code: "SERVICE_UNAVAILABLE" },
      }),
    );
    wrap();
    await submitDetails();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos enviar el código por WhatsApp.",
    );
    expect(api.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));
    expect(await screen.findByLabelText("Código de WhatsApp")).toBeVisible();
  });

  it("forgets a server-rejected stored proof and returns to verification", async () => {
    api.create.mockRejectedValueOnce(
      Object.assign(new Error("Verificá tu WhatsApp"), {
        data: { code: "PRECONDITION_FAILED" },
      }),
    );
    wrap();
    await submitDetails();
    expect(await screen.findByLabelText("Código de WhatsApp")).toBeVisible();
    expect(localStorage.getItem("turno:phone-proofs")).not.toContain(
      "p".repeat(43),
    );
  });

  it("skips the code when the server says this page needs none (demo or code off)", async () => {
    localStorage.clear();
    api.create.mockResolvedValue({ accessToken: "demo-token" });
    wrap({ phoneCodeRequired: false });
    await submitDetails();
    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.requestCode).not.toHaveBeenCalled();
  });

  it("retries create with the just-verified proof without consuming the code again when storage is unavailable", async () => {
    localStorage.clear();
    const write = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("storage unavailable");
      });
    api.create
      .mockRejectedValueOnce(
        Object.assign(new Error("Demasiados intentos"), {
          data: { code: "TOO_MANY_REQUESTS" },
        }),
      )
      .mockResolvedValueOnce({ accessToken: "retry-token" });
    wrap();
    try {
      await submitDetails();
      fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
        target: { value: "123456" },
      });
      fireEvent.click(
        screen.getByRole("button", { name: "Verificar y confirmar turno" }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Demasiados intentos",
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Verificar y confirmar turno" }),
      );
      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith(
          "/reserva/retry-token?nuevo=1",
        ),
      );
      expect(api.verifyCode).toHaveBeenCalledTimes(1);
      expect(api.create).toHaveBeenCalledTimes(2);
      expect(api.create.mock.calls[1]?.[0]).toMatchObject({
        proofToken: "v".repeat(43),
      });
    } finally {
      write.mockRestore();
    }
  });

  it.each(["12345", "12345a", "1234567"])(
    "rejects a code that is not six digits client-side: %s",
    async (code) => {
      localStorage.clear();
      wrap();
      await submitDetails();
      fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
        target: { value: code },
      });
      fireEvent.click(
        screen.getByRole("button", { name: "Verificar y confirmar turno" }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Ingresá el código de 6 dígitos",
      );
      expect(api.verifyCode).not.toHaveBeenCalled();
      expect(api.create).not.toHaveBeenCalled();
    },
  );

  it("returns to the client form when Cambiar WhatsApp is pressed", async () => {
    localStorage.clear();
    wrap();
    await submitDetails();
    fireEvent.click(
      await screen.findByRole("button", { name: "Cambiar WhatsApp" }),
    );
    expect(screen.getByLabelText("Tu WhatsApp")).toBeVisible();
    expect(screen.getByLabelText("Tu nombre")).toHaveValue("Juan");
    expect(screen.queryByLabelText("Código de WhatsApp")).toBeNull();
    expect(api.create).not.toHaveBeenCalled();
  });

  it("forgets a just-verified in-memory proof on PRECONDITION_FAILED and verifies again", async () => {
    localStorage.clear();
    api.create
      .mockRejectedValueOnce(
        Object.assign(new Error("Verificá tu WhatsApp"), {
          data: { code: "PRECONDITION_FAILED" },
        }),
      )
      .mockResolvedValueOnce({ accessToken: "reverified-token" });
    wrap();
    await submitDetails();
    fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
      target: { value: "123456" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Verificar y confirmar turno" }),
    );
    await waitFor(() => expect(api.requestCode).toHaveBeenCalledTimes(2));
    expect(localStorage.getItem("turno:phone-proofs")).not.toContain(
      "v".repeat(43),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Verificar y confirmar turno" }),
      ).not.toBeDisabled(),
    );
    fireEvent.change(screen.getByLabelText("Código de WhatsApp"), {
      target: { value: "654321" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Verificar y confirmar turno" }),
    );
    await waitFor(() => expect(api.verifyCode).toHaveBeenCalledTimes(2));
    expect(api.verifyCode.mock.calls[1]?.[0]).toMatchObject({ code: "654321" });
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        "/reserva/reverified-token?nuevo=1",
      ),
    );
  });

  it("when the slot was taken meanwhile: says so, goes back to the times (keeping what was typed) and refreshes them", async () => {
    api.create.mockRejectedValue(
      Object.assign(new Error("Ese horario se acaba de ocupar. Elegí otro."), {
        data: { code: "CONFLICT" },
      }),
    );
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juan" },
    });
    fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
      target: { value: "2984111222" },
    });
    const callsBefore = api.weekSlots.mock.calls.length;
    api.weekSlots.mockResolvedValue(weekResult({ "2026-11-09": ["12:30"] }));

    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));

    expect(
      await screen.findByText("Ese horario se acaba de ocupar. Elegí otro."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tu nombre")).not.toBeVisible();
    expect(screen.getByLabelText("Tu nombre")).toHaveValue("Juan");
    await waitFor(() =>
      expect(api.weekSlots.mock.calls.length).toBeGreaterThan(callsBefore),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Hoy 09:00" })).toBeNull(),
    );
  });

  it("keeps the form and shows the server's message for other refusals", async () => {
    api.create.mockRejectedValue(
      Object.assign(
        new Error("Ya tenés turnos reservados con este profesional"),
        {
          data: { code: "BAD_REQUEST" },
        },
      ),
    );
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juan" },
    });
    fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
      target: { value: "2984111222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));

    expect(
      await screen.findByText(
        "Ya tenés turnos reservados con este profesional",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tu nombre")).toHaveValue("Juan");
  });

  it("shows the abuse limit's message when booking is refused by it", async () => {
    api.create.mockRejectedValue(
      Object.assign(
        new Error("Demasiados intentos. Probá de nuevo más tarde."),
        {
          data: { code: "TOO_MANY_REQUESTS" },
        },
      ),
    );
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juan" },
    });
    fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
      target: { value: "2984111222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar turno" }));

    expect(
      await screen.findByText("Demasiados intentos. Probá de nuevo más tarde."),
    ).toBeInTheDocument();
  });

  it("keeps what was typed when going back to change the time", async () => {
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juan" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Cambiar horario" }));
    fireEvent.click(screen.getByRole("button", { name: "Hoy 14:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));

    expect(screen.getByLabelText("Tu nombre")).toHaveValue("Juan");
    expect(
      screen.getByText("Corte · Lunes 9 de noviembre · 14:00–14:30"),
    ).toBeInTheDocument();
  });

  it("keeps what was typed when going back to pick another day", async () => {
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    fireEvent.click(screen.getByRole("button", { name: /^Continuar/ }));
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Juan" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Cambiar horario" }));
    fireEvent.click(screen.getByRole("button", { name: "Mañana 14:00" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Continuar · Mañana 14:00" }),
    );

    expect(screen.getByLabelText("Tu nombre")).toHaveValue("Juan");
  });

  it("opens a waitlist notice's day and time once the service is chosen", async () => {
    wrap({}, { date: "2026-11-10", time: "09:30" });

    expect(
      screen.getByText(/Se liberó un turno: Mañana a las 09:30/),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "waitlist" })).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));

    expect(
      await screen.findByRole("button", { name: "Continuar · Mañana 09:30" }),
    ).toBeVisible();
    expect(api.weekSlots).toHaveBeenCalledWith({
      slug: "manuel",
      serviceId: "s1",
      weekStart: MONDAY,
    });
  });

  it("forgets the picked time when the client changes week, so it can never book an off-screen week", async () => {
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Hoy 09:00" }));
    expect(screen.getByRole("button", { name: /^Continuar/ })).toBeVisible();

    api.weekSlots.mockResolvedValue(weekResult({}));
    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));
    expect(screen.queryByRole("button", { name: /^Continuar/ })).toBeNull();
    await screen.findByText("Semana del 16 al 22 de noviembre");
    expect(screen.queryByRole("button", { name: /^Continuar/ })).toBeNull();

    // Back on the first week the time is free again, but not picked.
    api.weekSlots.mockResolvedValue(TWO_DAYS);
    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    expect(
      await screen.findByRole("button", { name: "Hoy 09:00" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: /^Continuar/ })).toBeNull();
  });

  it("walks to the last bookable week and stops there, asking only for weeks the API accepts", async () => {
    wrap();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    await screen.findByRole("button", { name: "Hoy 09:00" });

    // Today is 2026-11-09: the horizon (today + 60 days) is Friday 2027-01-08,
    // so the week of Monday 2027-01-04 is the last one.
    for (let i = 0; i < 8; i++)
      fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));

    expect(
      await screen.findByText("Semana del 4 al 10 de enero"),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Semana siguiente" }),
    ).toBeDisabled();
    await waitFor(() =>
      expect(api.weekSlots).toHaveBeenLastCalledWith(
        expect.objectContaining({ weekStart: "2027-01-04" }),
      ),
    );
    const requested = api.weekSlots.mock.calls.map(
      ([input]) => (input as { weekStart: string }).weekStart,
    );
    expect(requested.every((weekStart) => weekStart <= "2027-01-08")).toBe(
      true,
    );
  });

  it("drops the notice's time when the client moves to another week", async () => {
    wrap({}, { date: "2026-11-10", time: "09:30" });
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    await screen.findByRole("dialog", { name: "¿Cuándo venís?" });

    // Before the freed day's week answers, the client moves away and back.
    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));
    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));

    expect(
      await screen.findByRole("button", { name: "Mañana 09:30" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Continuar/ })).toBeNull();
  });

  it("opens a notice for a later week on that week", async () => {
    wrap({}, { date: "2026-11-25", time: "09:30" });
    expect(
      screen.getByText(/Se liberó un turno: mié 25 a las 09:30/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /^Corte(?! y)/ }));
    await waitFor(() =>
      expect(api.weekSlots).toHaveBeenCalledWith(
        expect.objectContaining({ weekStart: "2026-11-23" }),
      ),
    );
  });

  it("ignores a notice for a day outside the bookable range", () => {
    // The horizon is 60 days after 2026-11-09: 2027-01-08.
    wrap({}, { date: "2027-01-09", time: "09:30" });
    expect(screen.queryByText(/Se liberó un turno/)).toBeNull();
  });

  it("says so when the barber has no services yet", () => {
    wrap({ services: [] });
    expect(
      screen.getByText(/todavía no cargó sus servicios/),
    ).toBeInTheDocument();
  });
});
