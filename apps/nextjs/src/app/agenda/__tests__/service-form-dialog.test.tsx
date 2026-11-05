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

describe("service form dialog", () => {
  it("shows the schema's Spanish errors for an empty name and a zero duration", async () => {
    const { onSubmit } = setup();

    fill(/duración/i, "0");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(
      await screen.findByText("Ingresá el nombre del servicio"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("La duración debe ser de al menos 1 minuto"),
    ).toBeInTheDocument();
    expect(screen.getByText("Ingresá el precio")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits name, duration and price as numbers", async () => {
    const { onSubmit } = setup();

    fill(/nombre/i, "  Corte ");
    fireEvent.click(screen.getByRole("button", { name: "45 min" }));
    fill(/precio/i, "8000");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Corte",
        durationMin: 45,
        price: 8000,
      }),
    );
  });

  it("quick-pick chips fill the duration input and mark the chosen one", () => {
    setup();

    fireEvent.click(screen.getByRole("button", { name: "1 h 30 min" }));
    expect(screen.getByLabelText(/duración/i)).toHaveValue(90);
    expect(screen.getByRole("button", { name: "1 h 30 min" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "30 min" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("prefills the values when editing", () => {
    setup({
      service: { id: "s1", name: "Corte", durationMin: 60, price: 9000 },
    });

    expect(
      screen.getByRole("heading", { name: "Editar servicio" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/nombre/i)).toHaveValue("Corte");
    expect(screen.getByLabelText(/duración/i)).toHaveValue(60);
    expect(screen.getByLabelText(/precio/i)).toHaveValue(9000);
  });
});
