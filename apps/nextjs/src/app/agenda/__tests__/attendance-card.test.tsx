import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AttendanceStats } from "../_components/attendance-card";
import { AttendanceCard, monthRange } from "../_components/attendance-card";

const stats: AttendanceStats = {
  leadHours: 48,
  noShow: 3,
  lostAmount: 24000,
  unmarked: 2,
  underLead: { total: 4, noShow: 2, rate: 0.5 },
  overLead: { total: 10, noShow: 1, rate: 0.1 },
};

describe("attendance card", () => {
  it("says how many no-shows and how much money the month cost", () => {
    render(<AttendanceCard stats={stats} />);

    const card = screen.getByRole("region", { name: "Ausentes del mes" });
    expect(card).toHaveTextContent(
      /Este mes: 3 ausentes = \$\s?24\.000 perdidos/,
    );
  });

  it("compares bookings made under 48 h with the rest", () => {
    render(<AttendanceCard stats={stats} />);

    expect(screen.getByText("Reservaron con menos de 48 h")).toBeVisible();
    expect(screen.getByText("2 de 4 no vinieron (50%)")).toBeVisible();
    expect(screen.getByText("Con 48 h o más")).toBeVisible();
    expect(screen.getByText("1 de 10 no vinieron (10%)")).toBeVisible();
  });

  it("reminds the unmarked ones, singular and plural", () => {
    const { rerender } = render(<AttendanceCard stats={stats} />);
    expect(screen.getByText(/de 2 turnos\./)).toBeVisible();

    rerender(
      <AttendanceCard
        stats={{
          ...stats,
          noShow: 1,
          unmarked: 0,
          underLead: { total: 0, noShow: 0, rate: null },
        }}
      />,
    );
    expect(screen.getByText(/Este mes: 1 ausente =/)).toBeVisible();
    expect(screen.getByText("sin datos")).toBeVisible();
    expect(screen.queryByText(/Te falta marcar/)).toBeNull();
  });
});

describe("monthRange", () => {
  it("spans the month of the date, across a year end", () => {
    expect(monthRange("2026-11-10")).toEqual({
      from: "2026-11-01",
      to: "2026-12-01",
    });
    expect(monthRange("2026-12-31")).toEqual({
      from: "2026-12-01",
      to: "2027-01-01",
    });
  });
});
