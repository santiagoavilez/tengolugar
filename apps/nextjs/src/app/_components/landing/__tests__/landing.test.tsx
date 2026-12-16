import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import HomePage from "~/app/page";
import { SITE } from "~/lib/site";
import { About } from "../about";
import { CostCalculator } from "../cost-calculator";
import { TRIAL_HREF } from "../create-agenda";
import { Faq } from "../faq";
import { Hero } from "../hero";
import { LandingHeader } from "../landing-header";
import { Pains } from "../pains";
import { PhoneFrame } from "../phone-frame";
import { Pricing } from "../pricing";
import { Testimonials } from "../testimonials";
import { WhatsAppButton } from "../whatsapp-button";

vi.mock("~/env", () => ({ env: { WHATSAPP_BOOKING_CODE: "true" } }));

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
  it("gives each step in Cómo funciona a heading and a supporting line", () => {
    render(<HomePage />);

    for (const [name, body] of [
      ["Cargá servicios y horarios", "Precio, duración y días que atendés."],
      ["Compartí tu link", "En Instagram, WhatsApp o donde quieras."],
      [
        "Reservan solos",
        "Eligen servicio, día y hora libre. A vos te llega el aviso.",
      ],
    ] as const) {
      const title = screen.getByRole("heading", { level: 3, name });
      expect(title.nextElementSibling).toHaveTextContent(body);
    }
  });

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

  it("groups the questions by the barber's clients and by price and trial", () => {
    render(<Faq whatsappReminders />);

    for (const group of ["Vos y tus clientes", "Precio y prueba"]) {
      expect(
        screen.getByRole("heading", { level: 3, name: group }),
      ).toBeInTheDocument();
    }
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
        /seguís en el plan Free: tu link sigue tomando turnos, sin límite/,
      ),
    ).toBeInTheDocument();
  });

  it("shows the three plans from SITE in the pricing and the FAQ, with no list-price discount", () => {
    render(
      <>
        <Pricing features={[]} whatsappReminders />
        <Faq whatsappReminders />
      </>,
    );

    const pricing = screen.getByRole("region", { name: "Precio" });
    expect(pricing).toHaveTextContent("Free$0");
    expect(pricing).toHaveTextContent(`Básico$${SITE.prices.basico} por mes`);
    expect(pricing).toHaveTextContent(`Pro$${SITE.prices.pro} por mes`);
    expect(pricing).toHaveTextContent(
      "Turnos ilimitados desde tu link · asistente incluido · 3 fotos",
    );
    expect(pricing).toHaveTextContent(
      "80 mensajes de WhatsApp por mes · asistente incluido · 6 fotos",
    );
    expect(pricing).toHaveTextContent(
      "200 mensajes de WhatsApp por mes · asistente incluido · 12 fotos · cobro de seña",
    );
    expect(pricing).toHaveTextContent(
      "14 días gratis con todo lo de Pro, sin tarjeta. Después seguís en Free si no elegís un plan.",
    );
    expect(
      screen.getByText(
        `Hay tres planes: Free ($0), Básico ($${SITE.prices.basico} por mes) y Pro ($${SITE.prices.pro} por mes)`,
        { exact: false },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Todos toman turnos sin límite y traen el asistente;/),
    ).toBeInTheDocument();
    // The copilot cap is a cost, the same on every plan: no call counts.
    expect(screen.queryByText(/consultas al asistente/)).toBeNull();
    expect(
      screen.getByText(/Tus datos quedan y seguís en el plan Free/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/precio de lista/)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("offers the founder price and the referral month, and the trial", () => {
    render(<Pricing features={["Tu link de reservas"]} whatsappReminders />);

    const pricing = screen.getByRole("region", { name: "Precio" });
    expect(pricing).toHaveTextContent(
      `precio congelado por ${SITE.founder.frozenMonths} meses`,
    );
    expect(pricing).toHaveTextContent(
      "¿Conocés a alguien que trabaje con turnos? Si se suma y paga, tenés un mes gratis.",
    );
    expect(pricing).toHaveTextContent("Pagás en efectivo o por transferencia.");
    expect(screen.getByText("Tu link de reservas")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Crear mi agenda gratis" }),
    ).toHaveAttribute("href", TRIAL_HREF);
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
        /Si estás en Roca o Neuquén, te lo dejo andando en persona, donde atiendas\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Crear mi agenda gratis" }),
    ).toHaveAttribute("href", TRIAL_HREF);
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
  it("speaks to every trade, with the trial as the main action", () => {
    render(<Hero whatsappReminders />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Que te reserven mientras atendés",
    );
    expect(
      screen.getByText(
        "Compartí tu link y tus clientes eligen día y horario solos, a cualquier hora. A vos te llega el aviso al celu.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Para uñas, pestañas, cejas, peluquería, estética y más.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("14 días gratis · Sin tarjeta"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Crear mi agenda gratis" }),
    ).toHaveAttribute("href", TRIAL_HREF);
    expect(
      screen.getByRole("link", { name: "Ver cómo reserva un cliente" }),
    ).toHaveAttribute("href", "/demo");
  });

  it("gives the three benefits a bold title and supporting line", () => {
    const { unmount } = render(<Hero whatsappReminders />);
    const benefits = within(screen.getByRole("list", { name: "Beneficios" }));

    expect(benefits.getAllByRole("listitem")).toHaveLength(3);
    for (const [name, body] of [
      ["Reservas las 24 horas", "Reservan desde tu link mientras atendés."],
      [
        "Recordatorio por WhatsApp antes del turno",
        "Les llega antes del turno.",
      ],
      ["Tu agenda en el celular", "Todos tus turnos en un solo lugar."],
    ] as const) {
      const title = benefits.getByText(name, { selector: "strong" });
      expect(title.nextElementSibling).toHaveTextContent(body);
    }
    unmount();

    render(<Hero whatsappReminders={false} />);
    expect(
      screen.queryByText(/Recordatorio por WhatsApp/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Recordatorio antes del turno", { selector: "strong" })
        .nextElementSibling,
    ).toHaveTextContent("Les llega un aviso al celular.");
  });

  it("shows a morning of the agenda, labelled as an example, with the slot booked from the link", () => {
    render(<Hero whatsappReminders />);

    expect(screen.getByText("Nuevo turno")).toBeInTheDocument();
    expect(
      screen.getByText(/^Ejemplo de una mañana en tu agenda/),
    ).toBeInTheDocument();
  });

  it("puts the trial action and all three benefits before the example morning", () => {
    render(<Hero whatsappReminders />);

    const trial = screen.getByRole("link", { name: "Crear mi agenda gratis" });
    const benefits = screen.getByRole("list", { name: "Beneficios" });
    const morning = screen.getByText(/^Ejemplo de una mañana en tu agenda/);
    expect(
      trial.compareDocumentPosition(benefits) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      benefits.compareDocumentPosition(morning) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("offers the in-person setup in Roca or Neuquén by WhatsApp", () => {
    render(<Hero whatsappReminders />);

    const link = screen.getByRole("link", {
      name: "Te lo dejo andando en persona",
    });
    expect(new URL(link.getAttribute("href") ?? "").pathname).toBe(
      `/${SITE.whatsapp}`,
    );
  });
});

describe("landing header", () => {
  it("links the sections and the trial", () => {
    render(<LandingHeader />);

    expect(
      screen.getByRole("link", { name: "Crear mi agenda gratis" }),
    ).toHaveAttribute("href", TRIAL_HREF);
    for (const [name, href] of [
      ["Cómo funciona", "#como-funciona"],
      ["Precio", "#precios"],
      ["Preguntas", "#preguntas"],
    ] as const) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  });
});

describe("cost calculator", () => {
  const field = (name: string) => screen.getByRole("textbox", { name });

  it("starts from example numbers and shows the monthly loss and the turns that pay the plan", () => {
    render(<CostCalculator />);

    // 3 gaps × $20.000 × 4 weeks.
    expect(screen.getByText("$240.000")).toBeInTheDocument();
    expect(
      screen.getByText(/con un turno extra ya se pagó/),
    ).toBeInTheDocument();
  });

  it("recomputes with the professional's own numbers", () => {
    render(<CostCalculator />);

    fireEvent.change(field("Huecos por semana"), { target: { value: "5" } });
    fireEvent.change(field("Lo que cobrás un turno"), {
      target: { value: "15000" },
    });

    // Básico ($10.000) pays for itself with one $15.000 turn.
    expect(screen.getByText("$300.000")).toBeInTheDocument();
    expect(
      screen.getByText(/Básico cuesta .* con un turno extra ya se pagó/),
    ).toBeInTheDocument();
  });

  it("ignores what is not a number and hides the payback without a price", () => {
    render(<CostCalculator />);

    fireEvent.change(field("Lo que cobrás un turno"), {
      target: { value: "abc" },
    });

    expect(screen.getByText("$0")).toBeInTheDocument();
    expect(screen.queryByText(/ya se pagó/)).toBeNull();
  });
});

describe("pains", () => {
  it("pairs each scene with its fix", () => {
    render(<Pains whatsappReminders />);

    for (const scene of [
      "El hueco de la mañana que nadie llena.",
      "Contestar con las manos ocupadas, o tarde, y que el cliente se vaya con otro.",
      "La agenda en la cabeza y turnos que se pisan.",
      "El que no viene y no avisa.",
    ]) {
      expect(screen.getByRole("heading", { name: scene })).toBeInTheDocument();
    }
  });

  it("shows the client's reminder: the WhatsApp message while it is on, the phone notice otherwise", () => {
    const { unmount } = render(<Pains whatsappReminders />);
    expect(
      screen.getByText(
        "Hola Lucía, te recordamos tu turno de mañana a las 10:00 con Vicky.",
      ),
    ).toBeInTheDocument();
    unmount();

    render(<Pains whatsappReminders={false} />);
    expect(screen.queryByText(/te recordamos tu turno/)).toBeNull();
    expect(screen.getByText("Mañana tenés turno")).toBeInTheDocument();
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
