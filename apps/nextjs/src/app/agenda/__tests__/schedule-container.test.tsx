import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ScheduleContainer } from "../_components/schedule/schedule-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  updateSettings: vi.fn(),
  getWeekly: vi.fn(),
  listExceptions: vi.fn(),
  setWeekly: vi.fn(),
  createException: vi.fn(),
  deleteException: vi.fn(),
  replace: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
        queryKey: () => ["account", "me"],
      },
      updateSettings: {
        mutationOptions: (o: object) => ({
          mutationFn: api.updateSettings,
          ...o,
        }),
      },
    },
    schedule: {
      getWeekly: {
        queryOptions: (_i: undefined, o: object) => ({
          queryKey: ["weekly"],
          queryFn: api.getWeekly,
          ...o,
        }),
        queryKey: () => ["weekly"],
      },
      listExceptions: {
        queryOptions: (input: unknown, o: object) => ({
          queryKey: ["exceptions", input],
          queryFn: () => api.listExceptions(input),
          ...o,
        }),
        queryKey: () => ["exceptions"],
      },
      setWeekly: {
        mutationOptions: (o: object) => ({ mutationFn: api.setWeekly, ...o }),
      },
      createException: {
        mutationOptions: (o: object) => ({
          mutationFn: api.createException,
          ...o,
        }),
      },
      deleteException: {
        mutationOptions: (o: object) => ({
          mutationFn: api.deleteException,
          ...o,
        }),
      },
    },
  }),
}));

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ScheduleContainer />
    </QueryClientProvider>,
  );

describe("schedule container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.me.mockResolvedValue({
      account: { timezone: "America/Argentina/Buenos_Aires", holdMinutes: 30 },
      professional: {},
    });
    api.getWeekly.mockResolvedValue([]);
    api.listExceptions.mockResolvedValue([]);
  });

  it("saves the deposit hold with account settings and shows the saved value", async () => {
    api.updateSettings.mockImplementation(() => {
      api.me.mockResolvedValue({
        account: {
          timezone: "America/Argentina/Buenos_Aires",
          holdMinutes: 60,
        },
        professional: {},
      });
      return Promise.resolve();
    });
    wrap();
    const select = await screen.findByLabelText("Tiempo para mandar la seña");
    expect(select).toHaveValue("30");
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.getAttribute("value")),
    ).toEqual(["15", "30", "60", "120"]);
    expect(select).toHaveAccessibleDescription(
      "Si la clienta no sube el comprobante en este tiempo, el lugar se libera solo.",
    );
    fireEvent.change(select, { target: { value: "60" } });
    await waitFor(() => expect(select).toHaveValue("60"));
    expect(api.updateSettings.mock.calls[0]?.[0]).toEqual({ holdMinutes: 60 });
  });

  it("sends a barber who has not onboarded to /agenda", async () => {
    api.me.mockResolvedValue(null);
    wrap();
    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
    expect(api.getWeekly).not.toHaveBeenCalled();
  });

  it("saves the suggested week with minute-based rows", async () => {
    api.setWeekly.mockResolvedValue([]);
    wrap();
    fireEvent.click(
      await screen.findByRole("button", { name: /usar horario sugerido/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar horarios" }));

    await waitFor(() => expect(api.setWeekly).toHaveBeenCalled());
    const { rows } = api.setWeekly.mock.calls[0]?.[0] as {
      rows: { dayOfWeek: number; startMinute: number; endMinute: number }[];
    };
    expect(rows).toHaveLength(12);
    expect(rows[0]).toEqual({ dayOfWeek: 1, startMinute: 540, endMinute: 780 });
    expect(rows.some((r) => r.dayOfWeek === 0)).toBe(false);
    await waitFor(() =>
      expect(api.toast.success).toHaveBeenCalledWith("Horarios guardados"),
    );
  });

  it("shows server errors as a toast", async () => {
    api.setWeekly.mockRejectedValue(
      new Error("Los horarios de un mismo día no pueden superponerse"),
    );
    wrap();
    fireEvent.click(
      await screen.findByRole("button", { name: /usar horario sugerido/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar horarios" }));
    await waitFor(() =>
      expect(api.toast.error).toHaveBeenCalledWith(
        "Los horarios de un mismo día no pueden superponerse",
      ),
    );
  });

  it("shows a readable Spanish message for an input-validation failure", async () => {
    api.setWeekly.mockRejectedValue(
      Object.assign(new Error('[{"code":"too_small","path":["rows"]}]'), {
        data: {
          code: "BAD_REQUEST",
          zodError: {
            formErrors: [],
            fieldErrors: { rows: ["Cargá al menos un horario"] },
          },
        },
      }),
    );
    wrap();
    fireEvent.click(
      await screen.findByRole("button", { name: /usar horario sugerido/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar horarios" }));
    await waitFor(() =>
      expect(api.toast.error).toHaveBeenCalledWith("Cargá al menos un horario"),
    );
  });

  it("moves the 90-day window after local midnight without a reload", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // 23:59 in Buenos Aires (UTC-3) on 2026-11-05.
      vi.setSystemTime(new Date("2026-11-06T02:59:00Z"));
      wrap();
      await waitFor(() => expect(api.listExceptions).toHaveBeenCalledTimes(1));
      const first = api.listExceptions.mock.calls[0]?.[0] as { from: Date };
      expect(first.from.toISOString()).toBe("2026-11-05T03:00:00.000Z");

      vi.setSystemTime(new Date("2026-11-06T03:01:00Z"));
      document.dispatchEvent(new Event("visibilitychange"));

      await waitFor(() => expect(api.listExceptions).toHaveBeenCalledTimes(2));
      const second = api.listExceptions.mock.calls[1]?.[0] as { from: Date };
      expect(second.from.toISOString()).toBe("2026-11-06T03:00:00.000Z");
    } finally {
      vi.useRealTimers();
    }
  });

  it("loads the saved week and lists exceptions asking the next 90 days in the account zone", async () => {
    api.getWeekly.mockResolvedValue([
      { dayOfWeek: 6, startMinute: 600, endMinute: 780, id: "w1" },
    ]);
    api.listExceptions.mockResolvedValue([
      {
        id: "e1",
        kind: "day_off",
        startsAt: new Date("2026-11-27T03:00:00Z"),
        endsAt: new Date("2026-11-28T03:00:00Z"),
        note: null,
      },
    ]);
    wrap();

    expect(
      await screen.findByLabelText("Sábado: inicio del horario 1"),
    ).toHaveValue("10:00");
    expect(
      screen.getByRole("button", { name: "Guardar horarios" }),
    ).toBeDisabled();
    expect(
      await screen.findByText("Día libre · viernes 27 de noviembre"),
    ).toBeInTheDocument();

    const { from, to } = api.listExceptions.mock.calls[0]?.[0] as {
      from: Date;
      to: Date;
    };
    // Both bounds are local midnights of Buenos Aires (03:00 UTC), 90 days apart.
    expect(from.toISOString().slice(10)).toBe("T03:00:00.000Z");
    expect((to.getTime() - from.getTime()) / 86_400_000).toBe(90);
  });

  it("creates an exception and deletes another", async () => {
    api.createException.mockResolvedValue({});
    api.deleteException.mockResolvedValue(undefined);
    api.listExceptions.mockResolvedValue([
      {
        id: "e1",
        kind: "day_off",
        startsAt: new Date("2026-11-27T03:00:00Z"),
        endsAt: new Date("2026-11-28T03:00:00Z"),
        note: null,
      },
    ]);
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Agregar" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Fecha"), {
      target: { value: "2026-12-24" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(api.createException).toHaveBeenCalled());
    expect(api.createException.mock.calls[0]?.[0]).toEqual({
      kind: "day_off",
      startsAt: new Date("2026-12-24T03:00:00.000Z"),
      endsAt: new Date("2026-12-25T03:00:00.000Z"),
      note: undefined,
    });

    fireEvent.click(await screen.findByRole("button", { name: /^Eliminar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));
    await waitFor(() =>
      expect(api.deleteException.mock.calls[0]?.[0]).toEqual({ id: "e1" }),
    );
  });
});
