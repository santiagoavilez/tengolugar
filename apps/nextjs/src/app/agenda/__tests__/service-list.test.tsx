import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ServiceList } from "../_components/services/service-list";

const corte = {
  id: "s1",
  name: "Corte",
  durationMin: 30,
  price: 8000,
  isActive: true,
};
const barba = {
  id: "s2",
  name: "Barba",
  durationMin: 90,
  price: 5000,
  isActive: false,
};
const color = {
  id: "s3",
  name: "Color",
  durationMin: 45,
  price: 12000,
  isActive: true,
};

const noop = { onAdd: vi.fn(), onEdit: vi.fn(), onToggleActive: vi.fn() };

describe("service list", () => {
  it("lists active services first and marks inactive ones", () => {
    render(<ServiceList services={[barba, corte, color]} {...noop} />);

    const items = screen.getAllByRole("listitem");
    expect(
      items.map((li) => within(li).getByRole("heading").textContent),
    ).toEqual(["Corte", "Color", "Barba"]);
    const [first, , last] = items.map((li) => within(li));
    expect(last?.getByText("Inactivo")).toBeInTheDocument();
    expect(first?.queryByText("Inactivo")).toBeNull();
    expect(last?.getByText("1 h 30 min")).toBeInTheDocument();
    expect(first?.getByText(/\$\s8\.000/)).toBeInTheDocument();
  });

  it("invites to add the first service when there are none", () => {
    const onAdd = vi.fn();
    render(<ServiceList services={[]} {...noop} onAdd={onAdd} />);

    expect(screen.getByText(/agregá tu primer servicio/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Agregar servicio" }));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it("deactivates an active service and reactivates an inactive one", () => {
    const onToggleActive = vi.fn();
    render(
      <ServiceList
        services={[corte, barba]}
        {...noop}
        onToggleActive={onToggleActive}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Desactivar Corte" }));
    expect(onToggleActive).toHaveBeenLastCalledWith(corte, false);
    fireEvent.click(screen.getByRole("button", { name: "Reactivar Barba" }));
    expect(onToggleActive).toHaveBeenLastCalledWith(barba, true);
  });

  it("edits a service", () => {
    const onEdit = vi.fn();
    render(<ServiceList services={[corte]} {...noop} onEdit={onEdit} />);

    fireEvent.click(screen.getByRole("button", { name: "Editar Corte" }));
    expect(onEdit).toHaveBeenCalledWith(corte);
  });
});
