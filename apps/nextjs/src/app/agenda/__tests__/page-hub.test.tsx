import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PageHub } from "../_components/page-hub/page-hub";

const base = {
  name: "Juan Pérez",
  slug: "juan",
  publicLink: "turnobarberia.com/juan",
  photoPublicId: null,
  cloudName: "demo",
};

describe("page hub", () => {
  it("opens the profile, photos and public page", () => {
    render(<PageHub {...base} />);

    expect(screen.getByRole("heading", { name: "Mi página" })).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Perfil y link público: Juan Pérez" }),
    ).toHaveAttribute("href", "/agenda/perfil");
    expect(screen.getByText("JP")).toBeInTheDocument();
    expect(screen.getByText(base.publicLink)).toBeVisible();
    expect(screen.getByRole("link", { name: /Fotos/ })).toHaveAttribute(
      "href",
      "/agenda/fotos",
    );
    expect(screen.getByText("Tus trabajos en tu página pública")).toBeVisible();
    expect(screen.getByRole("link", { name: /Compartir/ })).toHaveAttribute(
      "href",
      "/agenda/compartir",
    );
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Ver mi página" })).toHaveAttribute(
      "href",
      "/juan",
    );
  });

  it("shows the photo instead of initials when there is one", () => {
    render(<PageHub {...base} photoPublicId="barbers/juan" />);

    expect(screen.queryByText("JP")).toBeNull();
    expect(document.querySelector("img")?.getAttribute("src")).toContain(
      "barbers/juan",
    );
  });
});
