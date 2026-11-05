import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ExceptionFormDialog } from "../_components/schedule/exception-form-dialog";
import { ExceptionList } from "../_components/schedule/exception-list";

const BA = "America/Argentina/Buenos_Aires";
const NOW = new Date("2026-11-21T15:00:00Z");

const exceptions = [
  {
    id: "e1",
    kind: "break" as const,
    startsAt: new Date("2026-11-21T16:00:00Z"),
    endsAt: new Date("2026-11-21T17:00:00Z"),
    note: null,
  },
  {
    id: "e2",
    kind: "vacation" as const,
    startsAt: new Date("2027-01-10T03:00:00Z"),
    endsAt: new Date("2027-01-18T03:00:00Z"),
    note: "Viaje",
  },
];

describe("exception list", () => {
  it("shows an empty state", () => {
    render(
      <ExceptionList
        exceptions={[]}
        timeZone={BA}
        now={NOW}
        onAdd={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText(/no tenés días libres/i)).toBeInTheDocument();
  });

  it("formats each exception in the account zone and shows the note", () => {
    render(
      <ExceptionList
        exceptions={exceptions}
        timeZone={BA}
        now={NOW}
        onAdd={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText("Pausa · hoy 13:00–14:00")).toBeInTheDocument();
    expect(
      screen.getByText("Vacaciones · 10 al 17 de enero"),
    ).toBeInTheDocument();
    expect(screen.getByText("Viaje")).toBeInTheDocument();
  });

  it("asks for confirmation before deleting", () => {
    const onDelete = vi.fn();
    render(
      <ExceptionList
        exceptions={exceptions}
        timeZone={BA}
        now={NOW}
        onAdd={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^eliminar vacaciones/i }),
    );
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));
    expect(onDelete).toHaveBeenCalledWith("e2");
  });

  it("can cancel the confirmation", () => {
    const onDelete = vi.fn();
    render(
      <ExceptionList
        exceptions={exceptions}
        timeZone={BA}
        now={NOW}
        onAdd={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^eliminar pausa/i }));
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Sí, eliminar" }),
    ).not.toBeInTheDocument();
  });
});

describe("exception form dialog", () => {
  const open = (onSubmit = vi.fn()) => {
    render(
      <ExceptionFormDialog
        open
        onOpenChange={vi.fn()}
        timeZone={BA}
        today="2026-11-21"
        isPending={false}
        onSubmit={onSubmit}
      />,
    );
    return onSubmit;
  };
  const dialog = () => within(screen.getByRole("dialog"));

  it("submits a day off as the whole local day", () => {
    const onSubmit = open();
    fireEvent.click(dialog().getByRole("button", { name: "Día libre" }));
    fireEvent.change(dialog().getByLabelText("Fecha"), {
      target: { value: "2026-11-27" },
    });
    fireEvent.click(dialog().getByRole("button", { name: "Agregar" }));
    expect(onSubmit).toHaveBeenCalledWith({
      kind: "day_off",
      startsAt: new Date("2026-11-27T03:00:00.000Z"),
      endsAt: new Date("2026-11-28T03:00:00.000Z"),
      note: undefined,
    });
  });

  it("submits a vacation with an inclusive end date and a note", () => {
    const onSubmit = open();
    fireEvent.click(dialog().getByRole("button", { name: "Vacaciones" }));
    fireEvent.change(dialog().getByLabelText("Desde"), {
      target: { value: "2027-01-10" },
    });
    fireEvent.change(dialog().getByLabelText("Hasta (inclusive)"), {
      target: { value: "2027-01-17" },
    });
    fireEvent.change(dialog().getByLabelText("Nota (opcional)"), {
      target: { value: "Viaje" },
    });
    fireEvent.click(dialog().getByRole("button", { name: "Agregar" }));
    expect(onSubmit).toHaveBeenCalledWith({
      kind: "vacation",
      startsAt: new Date("2027-01-10T03:00:00.000Z"),
      endsAt: new Date("2027-01-18T03:00:00.000Z"),
      note: "Viaje",
    });
  });

  it("submits a break with times", () => {
    const onSubmit = open();
    fireEvent.click(dialog().getByRole("button", { name: "Pausa" }));
    fireEvent.change(dialog().getByLabelText("Fecha"), {
      target: { value: "2026-11-21" },
    });
    fireEvent.change(dialog().getByLabelText("Desde las"), {
      target: { value: "13:00" },
    });
    fireEvent.change(dialog().getByLabelText("Hasta las"), {
      target: { value: "14:00" },
    });
    fireEvent.click(dialog().getByRole("button", { name: "Agregar" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "break",
        startsAt: new Date("2026-11-21T16:00:00.000Z"),
        endsAt: new Date("2026-11-21T17:00:00.000Z"),
      }),
    );
  });

  it("shows validation errors in Spanish and does not submit", () => {
    const onSubmit = open();
    fireEvent.click(dialog().getByRole("button", { name: "Agregar" }));
    expect(dialog().getByRole("alert")).toHaveTextContent("Elegí una fecha");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
