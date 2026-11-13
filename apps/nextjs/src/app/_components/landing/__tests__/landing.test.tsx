import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SITE } from "~/lib/site";
import { Faq } from "../faq";
import { Hero } from "../hero";
import { Pricing } from "../pricing";
import { WhatsAppButton } from "../whatsapp-button";

describe("landing", () => {
  it("renders seven native FAQ disclosures and the privacy link", () => {
    const { container } = render(<Faq />);

    expect(container.querySelectorAll("details > summary")).toHaveLength(7);
    for (const question of [
      "¿Mi cliente necesita una cuenta?",
      "¿Qué pasa si cambio de barbería?",
      "¿Cómo funcionan los recordatorios?",
      "¿Puedo bloquear horarios?",
      "¿Mis clientes pueden cancelar o cambiar el turno?",
      "¿Cuánto cuesta?",
      "¿Los datos de mis clientes son privados?",
    ]) {
      expect(screen.getByText(question).tagName).toBe("SUMMARY");
    }
    expect(screen.getByText("Política de privacidad")).toHaveAttribute(
      "href",
      "/privacidad",
    );
  });

  it("shows the same price from SITE in the pricing and the FAQ", () => {
    render(
      <>
        <Pricing features={[]} />
        <Faq />
      </>,
    );

    expect(screen.getByRole("region", { name: "Precios" })).toHaveTextContent(
      `ARS ${SITE.monthlyPrice}`,
    );
    expect(
      screen.getByText(new RegExp(`ARS ${SITE.monthlyPrice} por mes`)),
    ).toBeInTheDocument();
  });

  it("offers the founder discount from SITE in the pricing and the FAQ", () => {
    render(
      <>
        <Pricing features={[]} />
        <Faq />
      </>,
    );

    const offer = `${SITE.founder.discountPercent}% de descuento sobre el precio de lista para los primeros ${SITE.founder.spots} barberos`;
    expect(screen.getAllByText(new RegExp(offer))).toHaveLength(2);
  });

  it.each([false, true])(
    "builds the WhatsApp contact from SITE (floating: %s)",
    (floating) => {
      render(<WhatsAppButton floating={floating} />);

      const link = screen.getByRole("link", {
        name: "Escribime por WhatsApp",
      });
      const url = new URL(link.getAttribute("href") ?? "");
      expect(url.origin).toBe("https://wa.me");
      expect(url.pathname).toBe(`/${SITE.whatsapp}`);
      expect(url.searchParams.get("text")).toBe(
        `Hola, quiero saber más sobre ${SITE.name} para organizar mis turnos.`,
      );
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    },
  );
});

describe("hero", () => {
  it("keeps the WhatsApp reminder card to one short line of copy", () => {
    render(<Hero />);

    expect(
      screen.getByText(
        "Hola Lucas, mañana a las 10:00 tenés turno con Nico. ¿Confirmás?",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Respondé SÍ o NO PUEDO/)).toBeNull();
  });
});
