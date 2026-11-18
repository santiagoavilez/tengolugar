import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SITE } from "~/lib/site";
import { About } from "../about";
import { Faq } from "../faq";
import { Hero } from "../hero";
import { Pains } from "../pains";
import { PhoneFrame } from "../phone-frame";
import { Pricing } from "../pricing";
import { Testimonials } from "../testimonials";
import { WhatsAppButton } from "../whatsapp-button";

const FAQ_QUESTIONS = [
  "¿Mi cliente necesita una cuenta?",
  "¿De qué número les llega el WhatsApp a mis clientes?",
  "¿Les escribe a mis clientes para que vuelvan?",
  "¿Puedo bloquear horarios?",
  "¿Mis clientes pueden cancelar o cambiar el turno?",
  "¿Cuánto cuesta?",
  "¿Qué pasa cuando termina la prueba?",
  "¿Tengo que pagar con tarjeta?",
  "¿Me ayudás a configurarlo?",
  "¿Los datos de mis clientes son privados?",
];

describe("landing", () => {
  it("renders the FAQ as native disclosures with the privacy link", () => {
    const { container } = render(<Faq whatsappReminders />);

    expect(container.querySelectorAll("details > summary")).toHaveLength(
      FAQ_QUESTIONS.length,
    );
    for (const question of FAQ_QUESTIONS) {
      expect(screen.getByText(question).tagName).toBe("SUMMARY");
    }
    expect(screen.getByText("Política de privacidad")).toHaveAttribute(
      "href",
      "/privacidad",
    );
  });

  it("says the WhatsApp comes from the Tengo Lugar number only while the reminders are on", () => {
    const { unmount } = render(<Faq whatsappReminders />);
    expect(
      screen.getByText(/Del número de Tengo Lugar, no del tuyo/),
    ).toBeInTheDocument();
    unmount();

    render(<Faq whatsappReminders={false} />);
    expect(screen.queryByText(/Del número de Tengo Lugar/)).toBeNull();
    expect(
      screen.getByText(/Por ahora no les llega nada automático por WhatsApp/),
    ).toBeInTheDocument();
  });

  it("explains what happens when the trial ends", () => {
    render(<Faq whatsappReminders />);

    expect(
      screen.getByText(
        /el panel pasa a solo lectura y tu link no toma turnos nuevos/,
      ),
    ).toBeInTheDocument();
  });

  it("shows the same price from SITE in the pricing and the FAQ, with no list-price discount", () => {
    render(
      <>
        <Pricing features={[]} />
        <Faq whatsappReminders />
      </>,
    );

    expect(screen.getByRole("region", { name: "Precio" })).toHaveTextContent(
      `$${SITE.monthlyPrice} por mes`,
    );
    expect(
      screen.getByText(new RegExp(`\\$${SITE.monthlyPrice} por mes, lo mismo`)),
    ).toBeInTheDocument();
    expect(screen.queryByText(/precio de lista/)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("offers the founder spots left from SITE and the referral month", () => {
    render(<Pricing features={["Tu link de reservas"]} />);

    const pricing = screen.getByRole("region", { name: "Precio" });
    expect(pricing).toHaveTextContent(
      `Quedan ${SITE.founder.spotsLeft} lugares`,
    );
    expect(pricing).toHaveTextContent(
      `precio congelado por ${SITE.founder.frozenMonths} meses`,
    );
    expect(pricing).toHaveTextContent(
      "¿Conocés a otro barbero? Si se suma y paga, tenés un mes gratis.",
    );
    expect(pricing).toHaveTextContent("Pagás en efectivo o por transferencia.");
    expect(screen.getByText("Tu link de reservas")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Probar 30 días gratis" }),
    ).toHaveAttribute("href", "/sign-in");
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

  it("offers to set it up in person in Roca or Neuquén", () => {
    render(<About />);

    expect(
      screen.getByText(
        /Si estás en Roca o Neuquén, paso por tu barbería y te lo dejo andando\./,
      ),
    ).toBeInTheDocument();
  });

  it("describes every phone screenshot to assistive technology", () => {
    render(<PhoneFrame shot="agenda" alt="La agenda del día" />);

    expect(
      screen.getByRole("img", { name: "La agenda del día" }),
    ).toHaveAttribute("src", expect.stringContaining("agenda.png"));
  });

  it("renders a testimonial with its author", () => {
    render(
      <Testimonials
        items={[{ quote: "Me llena la mañana.", author: "Juan, Roca" }]}
      />,
    );

    expect(screen.getByText(/Me llena la mañana\./)).toBeInTheDocument();
    expect(screen.getByText("Juan, Roca")).toBeInTheDocument();
  });
});

describe("hero", () => {
  it("speaks to the barber who rents a chair, with the trial as the main action", () => {
    render(<Hero whatsappReminders />);

    expect(
      screen.getByText("Para barberos que alquilan box o atienden solos"),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Llená tus huecos sin contestar WhatsApp mientras cortás.",
    );
    expect(
      screen.getByRole("link", { name: "Probar 30 días gratis" }),
    ).toHaveAttribute("href", "/sign-in");
    expect(
      screen.getByRole("link", { name: "Ver cómo reserva un cliente" }),
    ).toHaveAttribute("href", "/demo");
  });

  it("shows the real WhatsApp reminder only while the reminders are on", () => {
    const { unmount } = render(<Hero whatsappReminders />);
    expect(
      screen.getByText(
        /Hola Lucas, te recordamos tu turno de mañana a las 10:00 con Nico\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/¿Confirmás\?/)).toBeNull();
    unmount();

    render(<Hero whatsappReminders={false} />);
    expect(screen.queryByText(/te recordamos tu turno/)).toBeNull();
  });
});

describe("pains", () => {
  it("pairs each scene with its fix", () => {
    render(<Pains whatsappReminders />);

    for (const scene of [
      "El hueco de la mañana que nadie llena.",
      "Contestar con la máquina en la mano, o tarde, y que el cliente se vaya con otro.",
      "La agenda en la cabeza y turnos que se pisan.",
      "El que no viene y no avisa.",
    ]) {
      expect(screen.getByRole("heading", { name: scene })).toBeInTheDocument();
    }
  });

  it("promises the WhatsApp reminder only while it is on", () => {
    const { unmount } = render(<Pains whatsappReminders />);
    expect(
      screen.getByText(/le llega un recordatorio por WhatsApp/),
    ).toBeInTheDocument();
    unmount();

    render(<Pains whatsappReminders={false} />);
    expect(
      screen.queryByText(/le llega un recordatorio por WhatsApp/),
    ).toBeNull();
    expect(
      screen.getByText(/se lo mandás vos por WhatsApp con un toque/),
    ).toBeInTheDocument();
  });
});
