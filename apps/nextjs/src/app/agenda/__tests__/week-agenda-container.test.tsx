import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { weekDays } from "~/lib/agenda-week";
import { addDays, longDate, todayIn } from "~/lib/schedule-exceptions";
import { formatPrice } from "~/lib/service-format";
import { WeekAgendaContainer } from "../_components/week/week-agenda-container";

const BA = "America/Argentina/Buenos_Aires";

const api = vi.hoisted(() => ({
  day: vi.fn(),
  services: vi.fn(),
  createAppointment: vi.fn(),
  createBlock: vi.fn(),
  push: vi.fn(),
  search: new URLSearchParams(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));
// The sheet's own actions are covered by the day view's tests.
vi.mock("../_components/day/booking-sheet", () => ({
  BookingSheet: (props: {
    booking: { id: string; clientName: string | null } | null;
    onClose: () => void;
  }) =>
    props.booking ? (
      <div role="dialog" aria-label="Detalle del turno">
        <p>{`sheet ${props.booking.id} ${props.booking.clientName ?? ""}`}</p>
        <button type="button" onClick={props.onClose}>
          Cerrar
        </button>
      </div>
    ) : null,
}));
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
      incomeSummary: { queryKey: () => ["incomeSummary"] },
      createAppointment: {
        mutationOptions: (o: object) => ({
          mutationFn: api.createAppointment,
          ...o,
        }),
      },
      createBlock: {
        mutationOptions: (o: object) => ({ mutationFn: api.createBlock, ...o }),
      },
    },
    service: {
      list: {
        queryOptions: () => ({ queryKey: ["services"], queryFn: api.services }),
      },
    },
  }),
}));

// A week two weeks ahead (relative to today: fixed dates become the past).
const days = weekDays(addDays(todayIn(new Date(), BA), 14));
const monday = days[0] ?? "";
// Buenos Aires is UTC-3: 12:00Z = 09:00 local.
const at = (hhmm: string, day = monday) => new Date(`${day}T${hhmm}:00Z`);

const dayData = (
  date: string,
  openRanges: { startsAt: Date; endsAt: Date }[],
  bookings: object[] = [],
  summary = { clients: 0, expected: 0, collected: 0 },
) => ({ timezone: BA, date, openRanges, exceptions: [], bookings, summary });

const booking = (id: string, kind: string, from: string, to: string) => ({
  id,
  kind,
  status: "confirmed",
  startsAt: at(from),
  endsAt: at(to),
  note: null,
  clientName: kind === "appointment" ? "Juan" : null,
  clientPhone: null,
  service: null,
});

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <WeekAgendaContainer timeZone={BA} slotStepMin={30} />
    </QueryClientProvider>,
  );

describe("week agenda container: income", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.search = new URLSearchParams(`vista=semana&fecha=${days[3]}`);
    api.services.mockResolvedValue([]);
  });

  it("sums the days of the week into one summary", async () => {
    api.day.mockImplementation(({ date }: { date: string }) =>
      Promise.resolve(
        date === monday || date === days[2]
          ? dayData(date, [], [], {
              clients: 2,
              expected: 10000,
              collected: 4000,
            })
          : dayData(date, []),
      ),
    );
    wrap();

    const region = await screen.findByRole("region", {
      name: "Resumen de la semana",
    });
    expect(region.textContent).toBe(
      `Clientes4Esperado${formatPrice(20000)}Cobrado${formatPrice(8000)}`,
    );
  });

  it("shows no summary for a week without appointments", async () => {
    api.day.mockImplementation(({ date }: { date: string }) =>
      Promise.resolve(dayData(date, [])),
    );
    wrap();

    await screen.findByTestId(`week-day-${monday}`);
    expect(
      screen.queryByRole("region", { name: "Resumen de la semana" }),
    ).toBeNull();
  });
});

describe("week agenda container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.search = new URLSearchParams(`vista=semana&fecha=${days[3]}`);
    // Monday 09:00-13:00 local: a booking 09:00-10:00 and a block 10:00-11:00.
    // Every other day is closed.
    api.day.mockImplementation(({ date }: { date: string }) =>
      Promise.resolve(
        date === monday
          ? dayData(
              date,
              [{ startsAt: at("12:00"), endsAt: at("16:00") }],
              [
                booking("b1", "appointment", "12:00", "13:00"),
                booking("b2", "block", "13:00", "14:00"),
              ],
            )
          : dayData(date, []),
      ),
    );
    api.services.mockResolvedValue([
      { id: "s1", name: "Corte", durationMin: 30, price: 8000, isActive: true },
    ]);
  });

  it("loads the seven days of the week that holds ?fecha=", async () => {
    wrap();

    await waitFor(() => expect(api.day).toHaveBeenCalledTimes(7));
    for (const day of days) expect(api.day).toHaveBeenCalledWith({ date: day });
  });

  it("shows each day's occupancy and links the day to the day view", async () => {
    wrap();

    // Two busy hours of four: the booking and the block both count.
    const link = await screen.findByRole("link", {
      name: `${longDate(monday)}, 50% ocupado`,
    });
    expect(link).toHaveAttribute("href", `/agenda?fecha=${monday}`);
    expect(
      screen.getByRole("link", {
        name: `${longDate(days[1] ?? "")}, no atendés`,
      }),
    ).toHaveAttribute("href", `/agenda?fecha=${days[1]}`);
    expect(
      screen.getAllByTestId("day-occupancy").map((e) => e.textContent),
    ).toEqual(["50%", "—", "—", "—", "—", "—", "—"]);
  });

  it("draws bookings and blocks without any text in the cells", async () => {
    wrap();

    const column = await screen.findByTestId(`week-day-${monday}`);
    await waitFor(() =>
      expect(within(column).getAllByTestId(/^busy-/)).toHaveLength(2),
    );
    expect(
      within(column).getByTestId("busy-appointment"),
    ).toBeEmptyDOMElement();
    expect(within(column).getByTestId("busy-block")).toBeEmptyDOMElement();
    expect(column).not.toHaveTextContent("Juan");
  });

  it("opens the booking's details sheet from the week, as in the day view", async () => {
    wrap();

    fireEvent.click(
      await screen.findByRole("button", {
        name: `Turno de Juan el ${longDate(monday)}, 09:00–10:00`,
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Detalle del turno" }),
    ).toHaveTextContent("sheet b1 Juan");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // A block opens its own details too (to unblock it).
    fireEvent.click(
      screen.getByRole("button", {
        name: `Bloqueado el ${longDate(monday)}, 10:00–11:00`,
      }),
    );
    expect(await screen.findByRole("dialog")).toHaveTextContent("sheet b2");
  });

  it("opens the day view's sheet at the gap's time and blocks it", async () => {
    api.createBlock.mockResolvedValue({ id: "new" });
    wrap();

    fireEvent.click(
      await screen.findByRole("button", {
        name: `Libre el ${longDate(monday)}, 11:00–13:00`,
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Agregar a tu agenda")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Bloquear" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Bloquear horario" }),
    );

    await waitFor(() =>
      expect(api.createBlock).toHaveBeenCalledWith(
        expect.objectContaining({ startsAt: at("14:00") }),
        expect.anything(),
      ),
    );
    expect(api.toast.success).toHaveBeenCalledWith("Horario bloqueado");
  });

  it("shows the server's non-blocking overlap warning after saving an appointment", async () => {
    api.createAppointment.mockResolvedValue({
      status: "completed",
      overlapWarning: true,
    });
    wrap();

    fireEvent.click(
      await screen.findByRole("button", {
        name: `Libre el ${longDate(monday)}, 11:00–13:00`,
      }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre del cliente"), {
      target: { value: "Juan" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Guardar turno" }),
    );

    await waitFor(() =>
      expect(api.toast.warning).toHaveBeenCalledWith(
        "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
      ),
    );
    expect(api.toast.success).toHaveBeenCalledWith("Turno cargado");
  });

  it("offers no gap shorter than the shortest service", async () => {
    api.services.mockResolvedValue([
      {
        id: "s1",
        name: "Corte",
        durationMin: 150,
        price: 8000,
        isActive: true,
      },
    ]);
    wrap();

    await screen.findByRole("link", {
      name: `${longDate(monday)}, 50% ocupado`,
    });
    // Wait for the 150-min service to load: until then one step is the minimum
    // and the 120-min gap is offered, so this waits on the real rule.
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /^Libre el/ }),
      ).not.toBeInTheDocument(),
    );
  });

  it("keeps showing the week when a refresh fails after it loaded", async () => {
    api.createBlock.mockResolvedValue({ id: "new" });
    wrap();

    fireEvent.click(
      await screen.findByRole("button", {
        name: `Libre el ${longDate(monday)}, 11:00–13:00`,
      }),
    );
    // The refresh after saving fails: the week already on screen stays.
    api.day.mockRejectedValue(new Error("boom"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("tab", { name: "Bloquear" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Bloquear horario" }),
    );

    // All seven days refetched (and failed), then let the rejections settle.
    await waitFor(() => expect(api.day).toHaveBeenCalledTimes(14));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: `${longDate(monday)}, 50% ocupado` }),
    ).toBeInTheDocument();
  });

  it("moves a whole week and keeps the week view in the URL", async () => {
    wrap();
    await screen.findByRole("link", { name: /50% ocupado/ });

    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));
    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));

    expect(api.push).toHaveBeenNthCalledWith(
      1,
      `/agenda?vista=semana&fecha=${addDays(monday, 7)}`,
    );
    expect(api.push).toHaveBeenNthCalledWith(
      2,
      `/agenda?vista=semana&fecha=${addDays(monday, -7)}`,
    );
  });

  it("says so when the week cannot load", async () => {
    api.day.mockRejectedValue(new Error("boom"));
    wrap();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tu agenda",
    );
  });
});
