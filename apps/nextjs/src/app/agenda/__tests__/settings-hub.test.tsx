import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SettingsHub } from "../_components/settings/settings-hub";

const base = {
  name: "Juan Pérez",
  publicLink: "turnobarberia.com/juan",
  photoPublicId: null,
  cloudName: "demo",
  account: <button type="button">Cerrar sesión</button>,
};

describe("settings hub", () => {
  it("opens the profile from the top row and lists the settings by group", () => {
    render(<SettingsHub {...base} />);

    expect(
      screen.getByRole("link", { name: "Perfil y link público: Juan Pérez" }),
    ).toHaveAttribute("href", "/agenda/perfil");
    expect(screen.getByText("JP")).toBeInTheDocument();

    const business = screen.getByRole("region", { name: "Tu negocio" });
    expect(
      within(business).getByRole("link", { name: /Servicios/ }),
    ).toHaveAttribute("href", "/agenda/servicios");
    expect(
      within(business).getByRole("link", { name: /Horarios y días libres/ }),
    ).toHaveAttribute("href", "/agenda/horarios");
    expect(
      within(business).getByRole("link", { name: /Fotos/ }),
    ).toHaveAttribute("href", "/agenda/fotos");

    const account = screen.getByRole("region", { name: "Cuenta" });
    expect(
      within(account).getByRole("button", { name: "Cerrar sesión" }),
    ).toBeVisible();
  });

  it("shows the photo instead of the initials when there is one", () => {
    render(<SettingsHub {...base} photoPublicId="barbers/juan" />);

    expect(screen.queryByText("JP")).toBeNull();
    expect(document.querySelector("img")?.getAttribute("src")).toContain(
      "barbers/juan",
    );
  });
});
