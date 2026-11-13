import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AgendaViews } from "../_components/agenda-views";

const nav = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.search,
}));
vi.mock("../_components/day/day-agenda-container", () => ({
  DayAgendaContainer: () => <p>day view</p>,
}));
vi.mock("../_components/month-summary", () => ({
  MonthSummary: (props: { date: string }) => <p>{`month of ${props.date}`}</p>,
}));
vi.mock("../_components/week/week-agenda-container", () => ({
  WeekAgendaContainer: () => <p>week view</p>,
}));

const renderViews = (query: string) => {
  nav.search = new URLSearchParams(query);
  render(
    <AgendaViews timeZone="America/Argentina/Buenos_Aires" slotStepMin={30} />,
  );
};

describe("agenda views: month income", () => {
  it("shows the month of the date on screen", () => {
    renderViews("vista=semana&fecha=2026-10-20");

    expect(screen.getByText("month of 2026-10-20")).toBeInTheDocument();
  });
});

describe("agenda views switch", () => {
  beforeEach(() => {
    nav.search = new URLSearchParams();
  });

  it("shows the day view by default", () => {
    renderViews("");

    expect(screen.getByText("day view")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Día" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Semana" })).toHaveAttribute(
      "href",
      "/agenda?vista=semana",
    );
  });

  it("shows the week view for ?vista=semana and keeps the date both ways", () => {
    renderViews("vista=semana&fecha=2026-11-12");

    expect(screen.getByText("week view")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Semana" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Día" })).toHaveAttribute(
      "href",
      "/agenda?fecha=2026-11-12",
    );
  });
});
