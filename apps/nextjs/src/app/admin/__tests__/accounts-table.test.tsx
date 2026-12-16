import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AdminAccount } from "../_components/accounts-table";
import { AccountsTable } from "../_components/accounts-table";

const ROW: AdminAccount = {
  id: "acc_1",
  kind: "individual",
  name: "Manuel",
  ownerClerkUserId: "user_manuel",
  whatsapp: "5492984123456",
  slug: "manuel",
  createdAt: new Date("2026-02-01T15:00:00Z"),
  accessStatus: "trial",
  accessUntil: new Date("2026-03-15T02:00:00Z"), // 14 March in Buenos Aires
  plan: "basico",
  effectivePlan: "pro",
  bookings7d: 9,
  linkBookings7d: 4,
  whatsappThisMonth: { messages: 12, estimatedUsd: 0.3588 },
  copilotThisMonth: {
    calls: 2,
    unresolved: 1,
    tokens: 1650,
    costUsd: 0.0123,
    cards: 2,
    discarded: 1,
  },
  state: "expiring",
  daysLeft: 3,
  email: "manuel@example.com",
  lastActiveAt: null,
};

const renderTable = (row: AdminAccount = ROW) => {
  const actions = {
    onExtend: vi.fn(),
    onSuspend: vi.fn(),
    onReactivate: vi.fn(),
    onSetUntil: vi.fn(),
    onSetPlan: vi.fn(),
  };
  render(<AccountsTable rows={[row]} pending={false} {...actions} />);
  return actions;
};

describe("AccountsTable", () => {
  it("shows the month's WhatsApp count and estimated USD", () => {
    renderTable();

    expect(
      screen.getByRole("columnheader", { name: "WhatsApp (mes)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("cell", { name: "12 · US$ 0,36" }),
    ).toBeInTheDocument();
  });

  it("shows a dash when monthly WhatsApp costs are unavailable", () => {
    renderTable({ ...ROW, whatsappThisMonth: null });

    expect(screen.getByRole("cell", { name: "—" })).toBeInTheDocument();
  });

  it("shows monthly copilot calls, tokens and cost next to WhatsApp", () => {
    renderTable();

    const whatsapp = screen.getByRole("columnheader", {
      name: "WhatsApp (mes)",
    });
    const copilot = screen.getByRole("columnheader", {
      name: "Copiloto (mes)",
    });
    expect(whatsapp.nextElementSibling).toBe(copilot);
    expect(
      screen.getByRole("cell", {
        name: "2 consultas · 1 sin resolver · 1 de 2 propuestas descartadas · 1650 tokens · US$ 0,0123",
      }),
    ).toBeInTheDocument();
  });

  it("shows zero copilot usage when the account made no calls", () => {
    renderTable({
      ...ROW,
      copilotThisMonth: {
        calls: 0,
        unresolved: 0,
        tokens: 0,
        costUsd: 0,
        cards: 0,
        discarded: 0,
      },
    });

    expect(
      screen.getByRole("cell", {
        name: "0 consultas · 0 sin resolver · 0 de 0 propuestas descartadas · 0 tokens · US$ 0,0000",
      }),
    ).toBeInTheDocument();
  });

  it("shows a dash when monthly copilot usage is unavailable", () => {
    renderTable({ ...ROW, copilotThisMonth: null });

    expect(screen.getByRole("cell", { name: "—" })).toBeInTheDocument();
  });

  it("shows the account, its contact, access and activity", () => {
    renderTable();
    const row = screen.getByRole("row", { name: /Manuel/ });

    for (const text of [
      "manuel@example.com",
      "5492984123456",
      "Prueba · por vencer",
      "14/03/2026",
      "3",
      "9",
      "4",
      "Sin datos",
    ])
      expect(within(row).getByText(text)).toBeInTheDocument();
  });

  it("shows the plan in use and sets the paid plan (Free is never set by hand)", () => {
    const actions = renderTable();
    const row = screen.getByRole("row", { name: /Manuel/ });
    expect(within(row).getByText("En uso: Pro")).toBeInTheDocument();
    const select = within(row).getByLabelText("Plan pago (Manuel)");
    expect(select).toHaveValue("basico");
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Básico", "Pro"]);

    fireEvent.change(select, { target: { value: "pro" } });
    expect(actions.onSetPlan).toHaveBeenCalledWith("acc_1", "pro");
  });

  it("says a lapsed trial is on Free", () => {
    renderTable({ ...ROW, state: "free", daysLeft: -2 });
    expect(screen.getByText("Prueba · en Free")).toBeInTheDocument();
  });

  it("runs +30 días, Suspender and a hand-set date (end of that day in Buenos Aires)", () => {
    const actions = renderTable();

    fireEvent.click(screen.getByRole("button", { name: "+30 días" }));
    fireEvent.click(screen.getByRole("button", { name: "Suspender" }));
    fireEvent.change(screen.getByLabelText("Vence el (Manuel)"), {
      target: { value: "2026-04-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar fecha" }));

    expect(actions.onExtend).toHaveBeenCalledWith("acc_1");
    expect(actions.onSuspend).toHaveBeenCalledWith("acc_1");
    expect(actions.onSetUntil).toHaveBeenCalledWith(
      "acc_1",
      new Date("2026-04-02T02:59:59.000Z"),
    );
  });

  it("shows the new date in the field after the list refreshes (no stale value to save back)", () => {
    const props = {
      pending: false,
      onExtend: vi.fn(),
      onSuspend: vi.fn(),
      onReactivate: vi.fn(),
      onSetUntil: vi.fn(),
      onSetPlan: vi.fn(),
    };
    const { rerender } = render(<AccountsTable rows={[ROW]} {...props} />);
    const field = () => screen.getByLabelText("Vence el (Manuel)");
    expect(field()).toHaveValue("2026-03-14");

    // "+30 días" succeeded and the list came back with the new end.
    rerender(
      <AccountsTable
        rows={[{ ...ROW, accessUntil: new Date("2026-04-13T02:00:00Z") }]}
        {...props}
      />,
    );

    expect(field()).toHaveValue("2026-04-12");
  });

  it("offers Reactivar instead of Suspender for a suspended account", () => {
    const actions = renderTable({
      ...ROW,
      accessStatus: "suspended",
      state: "expired",
    });

    expect(screen.queryByRole("button", { name: "Suspender" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reactivar" }));
    expect(actions.onReactivate).toHaveBeenCalledWith("acc_1");
  });
});
