import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ServiceFormDialog } from "../_components/services/service-form-dialog";

const setup = (
  props: Partial<Parameters<typeof ServiceFormDialog>[0]> = {},
) => {
  const onSubmit = vi.fn();
  render(
    <ServiceFormDialog
      open
      onOpenChange={vi.fn()}
      isPending={false}
      onSubmit={onSubmit}
      {...props}
    />,
  );
  return { onSubmit };
};

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const duration = () => screen.getByLabelText("Duración");
const price = () => screen.getByLabelText("Precio");

describe("service form dialog", () => {
  it("shows the schema's Spanish errors for an empty name and no price", async () => {
    const { onSubmit } = setup();

    click("Guardar");

    expect(
      await screen.findByText("Ingresá el nombre del servicio"),
    ).toBeInTheDocument();
    expect(screen.getByText("Ingresá el precio")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("has no free-typed duration or price, only buttons", () => {
    setup();

    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(duration()).toHaveTextContent("30 min");
    expect(price()).toHaveTextContent("Elegí un precio");
  });

  it("submits name, duration and a suggested price as numbers", async () => {
    const { onSubmit } = setup();

    fill(/nombre/i, "  Corte ");
    click("45 min");
    click(/^\$\s8\.000$/);
    click("Guardar");

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Corte",
        durationMin: 45,
        price: 8000,
      }),
    );
  });

  it("quick-pick chips set the duration and mark the chosen one", () => {
    setup();

    click("1 h 30 min");
    expect(duration()).toHaveTextContent("1 h 30 min");
    expect(screen.getByRole("button", { name: "1 h 30 min" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "30 min" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("steps the duration by 15 minutes between 15 min and 8 h", () => {
    setup();

    click("Sumar 15 minutos");
    expect(duration()).toHaveTextContent("45 min");
    click("Restar 15 minutos");
    click("Restar 15 minutos");
    expect(duration()).toHaveTextContent("15 min");
    expect(
      screen.getByRole("button", { name: "Restar 15 minutos" }),
    ).toBeDisabled();
  });

  it("snaps an off-grid duration to the 15-minute grid", () => {
    setup({
      service: { id: "s1", name: "Corte", durationMin: 104, price: 8000 },
    });

    click("Sumar 15 minutos");
    expect(duration()).toHaveTextContent("1 h 45 min");
    click("Restar 15 minutos");
    click("Restar 15 minutos");
    expect(duration()).toHaveTextContent("1 h 15 min");
  });

  it("caps the duration at 8 h", () => {
    setup({
      service: { id: "s1", name: "Corte", durationMin: 465, price: 8000 },
    });

    click("Sumar 15 minutos");
    expect(duration()).toHaveTextContent("8 h");
    expect(
      screen.getByRole("button", { name: "Sumar 15 minutos" }),
    ).toBeDisabled();
  });

  it("steps the price by $500 from zero and never goes negative", async () => {
    const { onSubmit } = setup();

    fill(/nombre/i, "Corte");
    click("Sumar $500");
    expect(price()).toHaveTextContent("$ 500");
    click("Restar $500");
    expect(price()).toHaveTextContent("$ 0");
    expect(screen.getByRole("button", { name: "Restar $500" })).toBeDisabled();
    click("Guardar");

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Corte",
        durationMin: 30,
        price: 0,
      }),
    );
  });

  it("brings an out-of-range price back under the cap", () => {
    setup({
      service: { id: "s1", name: "Corte", durationMin: 60, price: 200_000_000 },
    });

    click("Restar $500");
    expect(price()).toHaveTextContent("$ 1.000.000");
    expect(screen.getByRole("button", { name: "Sumar $500" })).toBeDisabled();
  });

  it("prefills the values when editing", () => {
    setup({
      service: { id: "s1", name: "Corte", durationMin: 60, price: 9000 },
    });

    expect(
      screen.getByRole("heading", { name: "Editar servicio" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/nombre/i)).toHaveValue("Corte");
    expect(duration()).toHaveTextContent("1 h");
    expect(price()).toHaveTextContent("$ 9.000");
  });
});
