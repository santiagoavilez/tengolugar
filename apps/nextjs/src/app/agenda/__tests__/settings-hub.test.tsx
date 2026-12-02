import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SettingsHub } from "../_components/settings/settings-hub";

const base = {
  account: <button type="button">Cerrar sesión</button>,
};

describe("settings hub", () => {
  it("lists operating settings, help and account actions", () => {
    render(<SettingsHub {...base} />);

    expect(
      screen.queryByRole("link", { name: /Perfil y link público/ }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: /Fotos/ })).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.getByRole("link", { name: /Ayuda/ })).toHaveAttribute(
      "href",
      "/agenda/ayuda",
    );

    const business = screen.getByRole("region", { name: "Tu negocio" });
    expect(
      within(business).getByRole("link", { name: /Servicios/ }),
    ).toHaveAttribute("href", "/agenda/servicios");
    expect(
      within(business).getByRole("link", { name: /Horarios y días libres/ }),
    ).toHaveAttribute("href", "/agenda/horarios");
    expect(
      within(business).getByRole("link", { name: /Seña/ }),
    ).toHaveAttribute("href", "/agenda/sena");

    const account = screen.getByRole("region", { name: "Cuenta" });
    expect(
      within(account).getByRole("button", { name: "Cerrar sesión" }),
    ).toBeVisible();
  });
});
