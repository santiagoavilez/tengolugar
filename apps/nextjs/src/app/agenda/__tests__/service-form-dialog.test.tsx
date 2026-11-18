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

  it("accepts exact typed values the schema allows", async () => {
    const { onSubmit } = setup();

    fill(/nombre/i, "Barba");
    fill(/^duración$/i, "20");
    fill(/^precio$/i, "7900");
    expect(screen.getByText("20 min")).toBeInTheDocument();
    click("Guardar");

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Barba",
        durationMin: 20,
        price: 7900,
      }),
    );
  });

  it("can go back to an exact value after using the steppers", async () => {
    const { onSubmit } = setup({
      service: { id: "s1", name: "Corte", durationMin: 104, price: 7900 },
    });

    click("Sumar 15 minutos");
    click("Sumar $500");
    expect(duration()).toHaveValue(105);
    expect(price()).toHaveValue(8000);
    fill(/^duración$/i, "104");
    fill(/^precio$/i, "7900");
    click("Guardar");

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Corte",
        durationMin: 104,
        price: 7900,
      }),
    );
  });

  it("shows the schema caps for typed values over them", async () => {
    const { onSubmit } = setup();

    fill(/nombre/i, "Corte");
    fill(/^duración$/i, "481");
    fill(/^precio$/i, "200000000");
    click("Guardar");

    expect(
      await screen.findByText("La duración no puede superar las 8 horas"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("El precio no puede superar $ 1.000.000"),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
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
    expect(duration()).toHaveValue(90);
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
    expect(duration()).toHaveValue(45);
    click("Restar 15 minutos");
    click("Restar 15 minutos");
    expect(duration()).toHaveValue(15);
    expect(
      screen.getByRole("button", { name: "Restar 15 minutos" }),
    ).toBeDisabled();
  });

  it("snaps an off-grid duration to the 15-minute grid", () => {
    setup({
      service: { id: "s1", name: "Corte", durationMin: 104, price: 8000 },
    });

    click("Sumar 15 minutos");
    expect(duration()).toHaveValue(105);
    click("Restar 15 minutos");
    click("Restar 15 minutos");
    expect(duration()).toHaveValue(75);
  });

  it("caps the duration at 8 h", () => {
    setup({
      service: { id: "s1", name: "Corte", durationMin: 465, price: 8000 },
    });

    click("Sumar 15 minutos");
    expect(duration()).toHaveValue(480);
    expect(
      screen.getByRole("button", { name: "Sumar 15 minutos" }),
    ).toBeDisabled();
  });

  it("steps the price by $500 from zero and never goes negative", async () => {
    const { onSubmit } = setup();

    fill(/nombre/i, "Corte");
    click("Sumar $500");
    expect(price()).toHaveValue(500);
    click("Restar $500");
    expect(price()).toHaveValue(0);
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
    expect(price()).toHaveValue(1_000_000);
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
    expect(duration()).toHaveValue(60);
    expect(price()).toHaveValue(9000);
  });
});
