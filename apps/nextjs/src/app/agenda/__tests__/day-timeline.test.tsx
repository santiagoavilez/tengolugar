import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DayBooking } from "../_components/day/types";
import { DayTimeline } from "../_components/day/day-timeline";

const BA = "America/Argentina/Buenos_Aires";
// Monday 2026-11-09, Buenos Aires = UTC-3.
const z = (hhmm: string) => new Date(`2026-11-09T${hhmm}:00Z`);

const appointment: DayBooking = {
  id: "b1",
  kind: "appointment",
  status: "confirmed",
  startsAt: z("13:00"),
  endsAt: z("13:30"),
  note: null,
  clientName: "Juan",
  clientPhone: null,
  service: { id: "s1", name: "Corte", durationMin: 30 },
};
const block: DayBooking = {
  id: "b2",
  kind: "block",
  status: "confirmed",
  startsAt: z("15:00"),
  endsAt: z("16:00"),
  note: "Trámite",
  clientName: null,
  clientPhone: null,
  service: null,
};

const renderTimeline = (
  over: Partial<Parameters<typeof DayTimeline>[0]> = {},
) => {
  const props = {
    date: "2026-11-09",
    timeZone: BA,
    openRanges: [{ startsAt: z("12:00"), endsAt: z("16:00") }],
    exceptions: [],
    bookings: [appointment, block],
    now: new Date("2026-11-05T12:00:00Z"),
    stepMin: 30,
    onSlotTap: vi.fn(),
    onBookingTap: vi.fn(),
    ...over,
  };
  render(<DayTimeline {...props} />);
  return props;
};

describe("day timeline", () => {
  it("shows appointments with time, client and service, and blocks as Bloqueado", () => {
    renderTimeline();

    const card = screen.getByRole("button", { name: /Juan/ });
    expect(card).toHaveTextContent("10:00–10:30");
    expect(card).toHaveTextContent("Corte");
    const blocked = screen.getByRole("button", { name: /Bloqueado/ });
    expect(blocked).toHaveTextContent("Bloqueado · Trámite");
    expect(blocked).toHaveTextContent("12:00–13:00");
  });

  it("offers one tappable slot per step across the visible hours", () => {
    const { onSlotTap } = renderTimeline();

    // Open 09:00-13:00 local: rows run 08:00-14:00.
    fireEvent.click(
      screen.getByRole("button", { name: "Agregar a las 09:30" }),
    );

    expect(onSlotTap).toHaveBeenCalledWith(z("12:30"));
    expect(
      screen.getByRole("button", { name: "Agregar a las 08:00" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Agregar a las 14:00" }),
    ).not.toBeInTheDocument();
  });

  it("labels pending-deposit appointments in the day timeline", () => {
    const pending = { ...appointment, status: "pending_deposit" as const };
    renderTimeline({ bookings: [pending] });
    const card = screen.getByRole("button", { name: /Juan/ });
    expect(card).toHaveTextContent("Seña pendiente");
  });

  it("follows the account step", () => {
    renderTimeline({ stepMin: 15 });

    expect(
      screen.getByRole("button", { name: "Agregar a las 09:15" }),
    ).toBeInTheDocument();
  });

  it("opens a booking when tapped", () => {
    const { onBookingTap } = renderTimeline();

    fireEvent.click(screen.getByRole("button", { name: /Juan/ }));

    expect(onBookingTap).toHaveBeenCalledWith(appointment);
  });

  it("labels exceptions", () => {
    renderTimeline({
      exceptions: [
        {
          id: "e1",
          kind: "break",
          startsAt: z("14:00"),
          endsAt: z("15:00"),
          note: null,
        },
      ],
    });

    expect(screen.getByText("Pausa")).toBeInTheDocument();
  });

  it("does not draw exceptions that fall outside the visible rows", () => {
    // Rows run 08:00-14:00 local: 05:00 and 20:00 are out of sight.
    const exception = (
      id: string,
      kind: "break" | "vacation",
      from: string,
      to: string,
    ) => ({ id, kind, startsAt: z(from), endsAt: z(to), note: null });
    renderTimeline({
      exceptions: [
        exception("before", "vacation", "08:00", "09:00"),
        exception("after", "vacation", "23:00", "23:30"),
        exception("inside", "break", "14:00", "14:30"),
      ],
    });

    expect(screen.getByText("Pausa")).toBeInTheDocument();
    expect(screen.queryByText("Vacaciones")).not.toBeInTheDocument();
  });

  it("renders a DST fall-back day without duplicate keys", () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      // Santiago 2026-04-04: 23:00-24:00 happens twice. 01:00Z-04:00Z = evening.
      renderTimeline({
        date: "2026-04-04",
        timeZone: "America/Santiago",
        openRanges: [
          {
            startsAt: new Date("2026-04-05T01:00:00Z"),
            endsAt: new Date("2026-04-05T04:00:00Z"),
          },
        ],
        exceptions: [],
        bookings: [],
        now: new Date("2026-04-01T12:00:00Z"),
      });

      expect(
        screen.getAllByRole("button", { name: "Agregar a las 23:00" }),
      ).toHaveLength(2);
      expect(
        error.mock.calls.filter((call) => String(call[0]).includes("same key")),
      ).toEqual([]);
    } finally {
      error.mockRestore();
    }
  });

  it("draws the now line only when viewing the day it belongs to", () => {
    renderTimeline({ now: z("14:00") });
    expect(screen.getByTestId("now-line")).toBeInTheDocument();
  });

  it("has no now line on another day", () => {
    renderTimeline();
    expect(screen.queryByTestId("now-line")).not.toBeInTheDocument();
  });

  it("shades the whole column and shows 08:00-21:00 when the day is closed", () => {
    renderTimeline({ openRanges: [], bookings: [] });

    expect(screen.queryAllByTestId("open-range")).toHaveLength(0);
    expect(
      screen.getByRole("button", { name: "Agregar a las 08:00" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Agregar a las 20:30" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Agregar a las 21:00" }),
    ).not.toBeInTheDocument();
  });

  it("flags started appointments still waiting for attendance, and only those", () => {
    renderTimeline({
      now: z("15:30"),
      bookings: [
        appointment,
        {
          ...appointment,
          id: "b3",
          startsAt: z("14:00"),
          endsAt: z("14:30"),
          status: "completed",
        },
        { ...appointment, id: "b4", startsAt: z("16:00"), endsAt: z("16:30") },
        block,
      ],
    });

    const flags = screen.getAllByRole("img", {
      name: "Falta marcar asistencia",
    });
    expect(flags).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /Juan/ })[0]).toContainElement(
      flags[0] ?? null,
    );
  });
});
