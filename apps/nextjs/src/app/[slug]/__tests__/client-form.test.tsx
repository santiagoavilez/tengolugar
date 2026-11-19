import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ClientForm } from "../_components/client-form";

describe("ClientForm legal notice", () => {
  it("links the terms and the privacy policy in a new tab next to the confirm button", () => {
    render(<ClientForm summary="Corte" onSubmit={vi.fn()} isPending={false} />);

    expect(
      screen.getByRole("button", { name: "Confirmar turno" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Al reservar aceptás los/)).toBeInTheDocument();
    for (const [name, href] of [
      ["Términos", "/terminos"],
      ["Política de Privacidad", "/privacidad"],
    ] as const) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
});
