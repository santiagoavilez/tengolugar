import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { WeekDay } from "../_components/week-grid";
import { WeekGrid } from "../_components/week-grid";

const BA = "America/Argentina/Buenos_Aires";
// Buenos Aires is UTC-3: 12:00Z is 09:00 on the professional's wall clock.
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00Z`);
const slot = (date: string, hhmm: string) => ({
  startsAt: at(date, hhmm),
  endsAt: new Date(at(date, hhmm).getTime() + 30 * 60_000),
});

const DAYS: WeekDay[] = [
  { date: "2026-11-09", status: "unavailable", slots: [] },
  {
    date: "2026-11-10",
    status: "open",
    slots: [slot("2026-11-10", "12:00"), slot("2026-11-10", "17:00")],
  },
  { date: "2026-11-11", status: "full", slots: [] },
  { date: "2026-11-12", status: "open", slots: [slot("2026-11-12", "12:00")] },
  { date: "2026-11-13", status: "closed", slots: [] },
  { date: "2026-11-14", status: "closed", slots: [] },
  { date: "2026-11-15", status: "closed", slots: [] },
];

const renderGrid = (over: Partial<Parameters<typeof WeekGrid>[0]> = {}) => {
  const props = {
    weekStart: "2026-11-09",
    days: DAYS,
    today: "2026-11-10",
    timeZone: BA,
    selected: null,
    onSelect: vi.fn(),
    canPrev: false,
    canNext: true,
    onPrev: vi.fn(),
    onNext: vi.fn(),
    isLoading: false,
    isError: false,
    ...over,
  };
  render(<WeekGrid {...props} />);
  return props;
};

describe("WeekGrid", () => {
  it("shows the week title, one column per day and the free times in the account zone", () => {
    renderGrid();
    expect(screen.getByText("Semana del 9 al 15 de noviembre")).toBeVisible();
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    const tuesday = screen.getByRole("listitem", { name: "Mar 10" });
    expect(
      within(tuesday).getByRole("button", { name: "Hoy 09:00" }),
    ).toHaveTextContent("09:00");
    expect(
      within(tuesday).getByRole("button", { name: "Hoy 14:00" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "jue 12 09:00" }),
    ).toBeInTheDocument();
  });

  it("labels full and closed days, and shows no times on unavailable ones", () => {
    renderGrid();
    expect(
      within(screen.getByRole("listitem", { name: "Mié 11" })).getByText(
        "Sin turnos",
      ),
    ).toBeVisible();
    expect(screen.getAllByText("No atiende")).toHaveLength(3);
    expect(
      within(screen.getByRole("listitem", { name: "Lun 9" })).queryAllByRole(
        "button",
      ),
    ).toHaveLength(0);
  });

  it("calls back with the picked start and marks it pressed", () => {
    const props = renderGrid({ selected: at("2026-11-10", "17:00") });
    expect(screen.getByRole("button", { name: "Hoy 14:00" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Hoy 09:00" }));
    expect(props.onSelect).toHaveBeenCalledWith(at("2026-11-10", "12:00"));
  });

  it("disables the arrows it cannot follow and calls the others", () => {
    const props = renderGrid({ canPrev: false, canNext: true });
    expect(
      screen.getByRole("button", { name: "Semana anterior" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("says when the whole week has no free time", () => {
    renderGrid({
      days: DAYS.map((d) => ({ ...d, status: "full" as const, slots: [] })),
    });
    expect(
      screen.getByText(
        "No quedan turnos esta semana. Probá la semana siguiente.",
      ),
    ).toBeVisible();
  });

  it("does not suggest the next week when there is none to go to", () => {
    renderGrid({
      canNext: false,
      days: DAYS.map((d) => ({ ...d, status: "full" as const, slots: [] })),
    });
    expect(screen.getByText("No quedan turnos esta semana.")).toBeVisible();
    expect(screen.queryByText(/Probá la semana siguiente/)).toBeNull();
  });

  it("shows a placeholder while loading and an error when the week fails", () => {
    renderGrid({ isLoading: true, days: [] });
    expect(screen.getByRole("status")).toHaveTextContent("Buscando horarios…");
    expect(screen.getByText("Semana del 9 al 15 de noviembre")).toBeVisible();
  });

  it("shows the error message when the week fails to load", () => {
    renderGrid({ isError: true, days: [] });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos cargar los horarios. Probá de nuevo en un rato.",
    );
  });
});
