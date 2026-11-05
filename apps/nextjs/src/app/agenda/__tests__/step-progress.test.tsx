import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StepProgress } from "../_components/onboarding/step-progress";

const steps = [
  { id: "a", label: "Perfil", icon: () => <svg /> },
  { id: "b", label: "Contacto", icon: () => <svg /> },
  { id: "c", label: "Sobre vos", icon: () => <svg /> },
];

describe("StepProgress", () => {
  it("renders one labelled item per step and marks the active one", () => {
    render(<StepProgress steps={steps} index={1} />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(screen.getByText("Perfil")).toBeInTheDocument();
    expect(screen.getAllByText(/Perfil|Contacto|Sobre vos/)).toHaveLength(3);
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[0]).not.toHaveAttribute("aria-current");
    expect(items[2]).not.toHaveAttribute("aria-current");
  });

  it("marks only the steps before the current one as done", () => {
    render(<StepProgress steps={steps} index={2} />);

    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveAttribute("data-state", "done");
    expect(items[1]).toHaveAttribute("data-state", "done");
    expect(items[2]).toHaveAttribute("data-state", "active");
  });

  it("exposes the 1-based position on the progressbar", () => {
    render(<StepProgress steps={steps} index={1} />);

    const bar = screen.getByRole("progressbar", { name: "Progreso" });
    expect(bar).toHaveAttribute("aria-valuenow", "2");
    expect(bar).toHaveAttribute("aria-valuemax", "3");
  });
});
