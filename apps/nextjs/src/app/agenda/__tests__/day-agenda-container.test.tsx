import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { addDays, todayIn } from "~/lib/schedule-exceptions";
import { formatPrice } from "~/lib/service-format";
import { DayAgendaContainer } from "../_components/day/day-agenda-container";

const BA = "America/Argentina/Buenos_Aires";
const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const z = (hhmm: string, day = "09") => new Date(`2026-11-${day}T${hhmm}:00Z`);

const api = vi.hoisted(() => ({
  day: vi.fn(),
  services: vi.fn(),
  weekly: vi.fn(),
  pendingDeposits: vi.fn(),
  createAppointment: vi.fn(),
  createBlock: vi.fn(),
  cancel: vi.fn(),
  markAttendance: vi.fn(),
  markReminderSent: vi.fn(),
  me: vi.fn(),
  push: vi.fn(),
  search: new URLSearchParams(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

// The pending-deposits card reads the public app URL for its WhatsApp links.
vi.mock("~/env", () => ({ env: {} }));
vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: api.push }),
  usePathname: () => "/agenda",
  useSearchParams: () => api.search,
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    booking: {
      day: {
        queryOptions: (input: { date: string }) => ({
          queryKey: ["day", input.date],
          queryFn: () => api.day(input),
        }),
        queryKey: () => ["day"],
      },
      createAppointment: {
        mutationOptions: (o: object) => ({
          mutationFn: api.createAppointment,
          ...o,
        }),
      },
      createBlock: {
        mutationOptions: (o: object) => ({ mutationFn: api.createBlock, ...o }),
      },
      cancel: {
        mutationOptions: (o: object) => ({ mutationFn: api.cancel, ...o }),
      },
      markAttendance: {
        mutationOptions: (o: object) => ({
          mutationFn: api.markAttendance,
          ...o,
        }),
      },
      attendanceStats: { queryKey: () => ["attendanceStats"] },
      incomeSummary: { queryKey: () => ["incomeSummary"] },
      markReminderSent: {
        mutationOptions: (o: object) => ({
          mutationFn: api.markReminderSent,
          ...o,
        }),
      },
      reminderList: { queryKey: () => ["reminderList"] },
    },
    account: {
      me: { queryOptions: () => ({ queryKey: ["me"], queryFn: api.me }) },
    },
    deposit: {
      pendingDeposits: {
        queryOptions: () => ({
          queryKey: ["pending-deposits"],
          queryFn: api.pendingDeposits,
        }),
      },
      approveDeposit: { mutationOptions: (o: object) => o },
      payAtVenue: { mutationOptions: (o: object) => o },
      rejectDeposit: { mutationOptions: (o: object) => o },
      resolveLateDeposit: { mutationOptions: (o: object) => o },
    },
    service: {
      list: {
        queryOptions: () => ({ queryKey: ["services"], queryFn: api.services }),
      },
    },
    schedule: {
      getWeekly: {
        queryOptions: () => ({ queryKey: ["weekly"], queryFn: api.weekly }),
      },
    },
  }),
}));

const NO_SUMMARY = { clients: 0, expected: 0, collected: 0 };

const appointment = {
  id: "b1",
  kind: "appointment" as const,
  status: "confirmed",
  startsAt: z("13:00"),
  endsAt: z("13:30"),
  note: null,
  clientName: "Juan",
  clientPhone: null,
  service: { id: "s1", name: "Corte", durationMin: 30 },
};

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DayAgendaContainer timeZone={BA} slotStepMin={30} />
    </QueryClientProvider>,
  );

describe("day agenda container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.pendingDeposits.mockResolvedValue([]);
    api.me.mockResolvedValue({ professional: { name: "Santi" } });
    api.search = new URLSearchParams("fecha=2026-11-09");
    api.day.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      openRanges: [{ startsAt: z("12:00"), endsAt: z("16:00") }],
      exceptions: [],
      summary: NO_SUMMARY,
      bookings: [],
    });
    api.services.mockResolvedValue([
      { id: "s1", name: "Corte", durationMin: 30, price: 8000, isActive: true },
      {
        id: "s2",
        name: "Viejo",
        durationMin: 30,
        price: 8000,
        isActive: false,
      },
    ]);
    api.weekly.mockResolvedValue([
      { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
    ]);
  });

  it("shows the pending deposit queue alongside the day agenda", async () => {
    api.pendingDeposits.mockResolvedValue([
      {
        bookingId: "deposit",
        clientName: "Ana",
        clientPhone: null,
        service: "Corte",
        startsAt: z("13:00"),
        uploadedAt: z("12:00"),
        amount: 2000,
        receiptRevision: "a".repeat(32),
        lateReason: null,
        proofIsPdf: false,
      },
    ]);
    wrap();
    expect(await screen.findByText("Nueva seña")).toBeVisible();
    expect(screen.getByText("Ana")).toBeVisible();
  });

  it("saves an overlapping historical visit and shows the non-blocking server warning", async () => {
    const date = addDays(todayIn(new Date(), BA), -10);
    api.search = new URLSearchParams(`fecha=${date}`);
    api.day.mockResolvedValue({
      timezone: BA,
      date,
      openRanges: [],
      exceptions: [],
      summary: NO_SUMMARY,
      bookings: [],
    });
    api.createAppointment.mockResolvedValue({
      status: "completed",
      overlapWarning: true,
    });
    wrap();
    fireEvent.click(
      await screen.findByRole("button", { name: "Agregar a las 10:00" }),
    );
    fireEvent.change(screen.getByLabelText("Nombre del cliente"), {
      target: { value: "Juan" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar turno" }));
    await waitFor(() =>
      expect(api.toast.warning).toHaveBeenCalledWith(
        "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
      ),
    );
    expect(api.toast.success).toHaveBeenCalledWith("Turno cargado");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("loads the day of ?fecha= and titles it in Spanish", async () => {
    // Relative to today (a fixed date breaks the day it becomes today): the
    // first Monday at least a week ahead, so the Monday shift still applies.
    let day = addDays(todayIn(new Date(), BA), 7);
    while (new Date(`${day}T12:00:00Z`).getUTCDay() !== 1)
      day = addDays(day, 1);
    api.search = new URLSearchParams(`fecha=${day}`);
    api.day.mockResolvedValue({
      timezone: BA,
      date: day,
      openRanges: [
        {
          startsAt: new Date(`${day}T12:00:00Z`),
          endsAt: new Date(`${day}T16:00:00Z`),
        },
      ],
      exceptions: [],
      summary: NO_SUMMARY,
      bookings: [],
    });
    const [, month, dayOfMonth] = day.split("-").map(Number);
    wrap();

    expect(
      await screen.findByText(
        `Lunes ${dayOfMonth} de ${MONTHS[(month ?? 1) - 1]}`,
      ),
    ).toBeInTheDocument();
    expect(api.day).toHaveBeenCalledWith({ date: day });
    expect(
      await screen.findByRole("button", { name: "Agregar a las 10:00" }),
    ).toBeInTheDocument();
  });

  it("navigates by writing the date in the URL", async () => {
    // Relative to today: the app drops ?fecha= for today, so neither neighbour may be today.
    const day = addDays(todayIn(new Date(), BA), 10);
    api.search = new URLSearchParams(`fecha=${day}`);
    wrap();
    await waitFor(() => expect(api.day).toHaveBeenCalledWith({ date: day }));

    fireEvent.click(screen.getByRole("button", { name: "Día siguiente" }));
    fireEvent.click(screen.getByRole("button", { name: "Día anterior" }));

    expect(api.push).toHaveBeenNthCalledWith(
      1,
      `/agenda?fecha=${addDays(day, 1)}`,
    );
    expect(api.push).toHaveBeenNthCalledWith(
      2,
      `/agenda?fecha=${addDays(day, -1)}`,
    );
  });

  it("falls back to today (account zone) for a bad date and 'Hoy' drops the param", async () => {
    api.search = new URLSearchParams("fecha=nada");
    wrap();

    expect(await screen.findByText(/^Hoy · /)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hoy" })).toBeDisabled();
  });

  it("'Hoy' from another day pushes the bare pathname, without ?fecha=", async () => {
    api.search = new URLSearchParams("fecha=2020-01-06");
    wrap();
    await screen.findByText("Lunes 6 de enero");

    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));

    expect(api.push).toHaveBeenCalledTimes(1);
    expect(api.push).toHaveBeenCalledWith("/agenda");
  });

  it("clears the server error of one tab when switching to the other", async () => {
    api.createAppointment.mockRejectedValue(
      new Error("Ese horario ya está ocupado"),
    );
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Agregar a las 10:00" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre del cliente"), {
      target: { value: "Juan" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Guardar turno" }),
    );
    expect(
      await within(dialog).findByText("Ese horario ya está ocupado"),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("tab", { name: "Bloquear" }));

    await waitFor(() =>
      expect(
        within(dialog).queryByText("Ese horario ya está ocupado"),
      ).not.toBeInTheDocument(),
    );
  });

  it("keeps a pending save alive when the tab changes mid-request", async () => {
    let resolve!: (value: unknown) => void;
    api.createAppointment.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Agregar a las 10:00" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre del cliente"), {
      target: { value: "Juan" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Guardar turno" }),
    );
    await waitFor(() => expect(api.createAppointment).toHaveBeenCalled());

    fireEvent.click(within(dialog).getByRole("tab", { name: "Bloquear" }));

    // TanStack batches observer updates on a timer: let a reset re-render.
    await new Promise((r) => setTimeout(r, 0));
    // Still pending: the other tab cannot submit a second request meanwhile.
    expect(
      within(dialog).getByRole("button", { name: "Guardando..." }),
    ).toBeDisabled();
    resolve({ id: "b1" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(api.toast.success).toHaveBeenCalledWith("Turno cargado");
  });

  it("enters an appointment from a tapped slot with the right instants, then refreshes", async () => {
    api.createAppointment.mockResolvedValue({ id: "b1" });
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Agregar a las 10:00" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre del cliente"), {
      target: { value: "Juan" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Guardar turno" }),
    );

    await waitFor(() =>
      expect(api.createAppointment).toHaveBeenCalledWith(
        {
          serviceId: "s1",
          startsAt: z("13:00"),
          clientName: "Juan",
          clientPhone: undefined,
        },
        expect.anything(),
      ),
    );
    await waitFor(() => expect(api.day).toHaveBeenCalledTimes(2));
    expect(api.toast.success).toHaveBeenCalledWith("Turno cargado");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("only offers active services", async () => {
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Agregar a las 10:00" }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/Corte/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Viejo/)).not.toBeInTheDocument();
  });

  it("keeps the dialog open and shows the conflict when the slot is taken", async () => {
    api.createBlock.mockRejectedValue(new Error("Ese horario ya está ocupado"));
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Agregar a las 10:00" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("tab", { name: "Bloquear" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Bloquear horario" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Ese horario ya está ocupado",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps the WhatsApp draft with the saved reason after a cancelled booking leaves the agenda", async () => {
    const day = {
      timezone: BA,
      date: "2026-11-09",
      openRanges: [{ startsAt: z("12:00"), endsAt: z("16:00") }],
      exceptions: [],
      summary: NO_SUMMARY,
      bookings: [],
    };
    api.day.mockResolvedValue(day).mockResolvedValueOnce({
      ...day,
      bookings: [{ ...appointment, clientPhone: "011 15-1234-5678" }],
    });
    api.me.mockResolvedValue({
      professional: { name: "Santi", slug: "santi" },
    });
    api.cancel.mockResolvedValue({
      id: "b1",
      status: "cancelled",
      noticeSent: false,
      reason: "El local no abre",
    });
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: /Juan/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Cancelar turno" }),
    );
    fireEvent.change(within(dialog).getByLabelText("Motivo (opcional)"), {
      target: { value: "Cambio de horario" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Sí, cancelar" }),
    );

    await waitFor(() =>
      expect(api.cancel).toHaveBeenCalledWith(
        { id: "b1", reason: "Cambio de horario" },
        expect.anything(),
      ),
    );
    const draft = await within(dialog).findByRole("link", {
      name: "Avisar por WhatsApp",
    });
    expect(draft).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/5491112345678"),
    );
    const text = new URL(draft.getAttribute("href") ?? "").searchParams.get(
      "text",
    );
    expect(text).toContain("El local no abre");
    expect(text).not.toContain("Cambio de horario");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Volver a la agenda" }),
    );
    expect(
      screen.queryByRole("button", { name: /Juan/ }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("marks the attendance of a past appointment and keeps the details open", async () => {
    // 2026-11-09 is already in the past for the real clock.
    api.day.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      openRanges: [{ startsAt: z("12:00"), endsAt: z("16:00") }],
      exceptions: [],
      summary: NO_SUMMARY,
      bookings: [appointment],
    });
    api.markAttendance.mockResolvedValue({ id: "b1", status: "no_show" });
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: /Juan/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "No vino" }));

    await waitFor(() =>
      expect(api.markAttendance).toHaveBeenCalledWith(
        { id: "b1", status: "no_show" },
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(api.toast.success).toHaveBeenCalledWith("Asistencia guardada"),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // The month's income in the agenda header follows the attendance.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["incomeSummary"] });
    invalidate.mockRestore();
  });

  it("records the WhatsApp reminder when the barber opens it, signed with their name", async () => {
    api.day.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      openRanges: [],
      exceptions: [],
      summary: NO_SUMMARY,
      bookings: [
        {
          ...appointment,
          clientPhone: "5492984123456",
          reminder: { state: "pending" },
        },
      ],
    });
    api.markReminderSent.mockResolvedValue({ id: "b1" });
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: /Juan/ }));
    const dialog = await screen.findByRole("dialog");
    const link = within(dialog).getByRole("link", {
      name: "Recordar por WhatsApp",
    });
    await waitFor(() =>
      expect(decodeURIComponent(link.getAttribute("href") ?? "")).toContain(
        "con Santi.",
      ),
    );
    fireEvent.click(link);

    await waitFor(() =>
      expect(api.markReminderSent).toHaveBeenCalledWith(
        { id: "b1" },
        expect.anything(),
      ),
    );
  });

  it("summarizes the day's clients, expected and collected income", async () => {
    api.day.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      openRanges: [{ startsAt: z("12:00"), endsAt: z("16:00") }],
      exceptions: [],
      summary: { clients: 2, expected: 13000, collected: 8000 },
      bookings: [appointment],
    });
    wrap();

    const summary = await screen.findByRole("region", {
      name: "Resumen del día",
    });
    expect(summary.textContent).toBe(
      `Clientes2Esperado${formatPrice(13000)}Cobrado${formatPrice(8000)}`,
    );
  });

  it("hides the summary on a day without appointments", async () => {
    wrap();
    await screen.findByRole("button", { name: "Agregar a las 10:00" });
    expect(
      screen.queryByRole("region", { name: "Resumen del día" }),
    ).toBeNull();
  });

  it("points to Horarios when there is no weekly schedule", async () => {
    api.weekly.mockResolvedValue([]);
    wrap();

    expect(
      await screen.findByText(/Todavía no cargaste tus horarios/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Cargar horarios" }),
    ).toHaveAttribute("href", "/agenda/horarios");
  });

  it("says so when the day is closed but a schedule exists", async () => {
    api.day.mockResolvedValue({
      timezone: BA,
      date: "2026-11-09",
      openRanges: [],
      exceptions: [],
      summary: NO_SUMMARY,
      bookings: [],
    });
    wrap();

    expect(await screen.findByText("Este día no atendés")).toBeInTheDocument();
    expect(
      screen.queryByText(/Todavía no cargaste tus horarios/),
    ).not.toBeInTheDocument();
  });

  it("shows an error instead of a blank screen when the day fails", async () => {
    api.day.mockRejectedValue(new Error("boom"));
    wrap();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tu agenda",
    );
  });
});
