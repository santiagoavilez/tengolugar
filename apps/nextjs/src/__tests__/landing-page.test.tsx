import { existsSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import HomePage from "~/app/page";

describe("landing page", () => {
  it("speaks to independent barbers and sends them to create their agenda", () => {
    render(<HomePage />);

    expect(
      screen.getByRole("heading", { level: 1, name: /tu agenda/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Para barberos independientes")).toBeVisible();
    for (const cta of screen.getAllByRole("link", { name: "Crear mi agenda" }))
      expect(cta).toHaveAttribute("href", "/sign-in");
  });

  it("lists what the product actually does today", () => {
    render(<HomePage />);

    for (const feature of [
      "Tu link de reservas",
      "Avisos en tu celular",
      "Recordatorio automático por WhatsApp",
      "Código de confirmación por WhatsApp",
      "Lista de espera",
      "Ausencias a la vista",
      "Agenda del día y de la semana",
    ])
      expect(
        screen.getByRole("heading", { name: feature }),
        feature,
      ).toBeInTheDocument();
  });

  it("links the terms and the privacy policy from the footer", () => {
    render(<HomePage />);

    expect(screen.getByRole("link", { name: "Términos" })).toHaveAttribute(
      "href",
      "/terminos",
    );
    expect(screen.getByRole("link", { name: "Privacidad" })).toHaveAttribute(
      "href",
      "/privacidad",
    );
  });

  it("invites to try the demo as a client and as the barber", () => {
    render(<HomePage />);

    for (const link of screen.getAllByRole("link", { name: "Ver la demo" }))
      expect(link).toHaveAttribute("href", "/demo");
    expect(
      screen.getByRole("link", { name: "Probar el panel" }),
    ).toHaveAttribute("href", "/probar");
  });

  it("shows real demo screenshots in the phone mockups, hidden from assistive technology", () => {
    const { container } = render(<HomePage />);

    const sources = [...container.querySelectorAll("img")].map((img) =>
      decodeURIComponent(img.getAttribute("src") ?? ""),
    );
    for (const shot of ["page", "booking", "agenda", "notifications"]) {
      expect(
        sources.some((src) => src.includes(`/landing/${shot}.png`)),
        shot,
      ).toBe(true);
      expect(existsSync(`public/landing/${shot}.png`), shot).toBe(true);
    }
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });
});
