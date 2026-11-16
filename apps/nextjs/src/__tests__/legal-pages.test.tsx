import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import PrivacyPage from "~/app/privacidad/page";
import TermsPage from "~/app/terminos/page";
import { SITE } from "~/lib/site";

describe("terms page", () => {
  it("says the app does not handle payments and gives a contact", () => {
    render(<TermsPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Términos y condiciones" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/no cobra ni procesa pagos/i)).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: SITE.contactEmail }))
      expect(link).toHaveAttribute("href", `mailto:${SITE.contactEmail}`);
  });
});

describe("privacy page", () => {
  it("lists the data kept for barbers and their clients", () => {
    render(<PrivacyPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Política de privacidad" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Qué datos guardamos" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/nombre y teléfono/i)).toBeInTheDocument();
  });

  it("names every provider that receives personal data", () => {
    render(<PrivacyPage />);

    for (const provider of [
      "Clerk",
      "Vercel",
      "Supabase",
      "Cloudinary",
      "Meta (WhatsApp)",
      "Google Maps",
      "Sentry",
    ])
      expect(
        screen.getByText(new RegExp(`^${provider.replace(/[()]/g, "\\$&")}`)),
      ).toBeInTheDocument();
  });

  it("carries the notice Ley 25.326 requires", () => {
    render(<PrivacyPage />);

    expect(
      screen.getByText(/AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/intervalos no inferiores a seis meses/i),
    ).toBeInTheDocument();
  });
});
