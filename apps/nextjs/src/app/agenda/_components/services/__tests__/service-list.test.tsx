import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ServiceList } from "../service-list";

const service = {
  id: "service-1",
  name: "Corte",
  durationMin: 30,
  price: 15000,
  isActive: true,
};
const callbacks = {
  onAdd: vi.fn(),
  onEdit: vi.fn(),
  onToggleActive: vi.fn(),
};

describe("ServiceList", () => {
  it("hides service actions and explains the demo restriction", () => {
    render(<ServiceList services={[service]} isDemo {...callbacks} />);

    expect(
      screen.getByText("En la demo no se pueden cambiar los servicios."),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Agregar servicio" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar Corte" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Desactivar Corte" }),
    ).toBeNull();
  });

  it("shows create, edit, and activation actions outside the demo", () => {
    render(<ServiceList services={[service]} {...callbacks} />);

    expect(
      screen.getByRole("button", { name: "Agregar servicio" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Editar Corte" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Desactivar Corte" }),
    ).toBeVisible();
  });
});
