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

describe("terms page sections (2026-11-19 update)", () => {
  it("adds the signup age, the barber plan, client notices and content rules", () => {
    render(<TermsPage />);

    for (const name of [
      "Requisitos para registrarse",
      "Plan y pagos del profesional",
      "Avisos a clientes",
      "Contenido que publica el profesional",
    ])
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    expect(screen.getByText(/mayor de 18 años/)).toBeInTheDocument();
    expect(
      screen.getByText(/se atrasa más de 10 días, la cuenta pasa al plan Free/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/al menos 30 días de anticipación/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `Básico, de $${SITE.prices.basico} por mes, y Pro, de $${SITE.prices.pro} por mes`,
        { exact: false },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/pagos entre el profesional y su cliente/),
    ).toBeInTheDocument();
  });

  it("warns before important changes and caps liability at three months paid", () => {
    render(<TermsPage />);

    expect(
      screen.getByText(/te avisamos antes por WhatsApp o mail/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/monto que haya pagado en los últimos 3 meses/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`El servicio lo presta ${SITE.owner}.`),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\[CUIT\]|\[DOMICILIO\]/);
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
      "OpenAI",
    ])
      expect(
        screen.getByText(new RegExp(`^${provider.replace(/[()]/g, "\\$&")}`)),
      ).toBeInTheDocument();
  });

  it("separates the controller of barber data from that of client data", () => {
    render(<PrivacyPage />);

    expect(
      screen.getByText(/el responsable es cada profesional/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Seguridad" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Las conexiones van cifradas/)).toBeInTheDocument();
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

describe("agenda assistant (2026-12-09 update)", () => {
  it("tells the professional what the assistant sends to OpenAI and that it can be wrong", () => {
    render(<TermsPage />);

    expect(
      screen.getByRole("heading", { name: "Asistente de agenda" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/revisá cada propuesta antes de confirmarla/),
    ).toBeInTheDocument();
  });

  it("discloses that OpenAI receives what the professional writes, client names included", () => {
    render(<PrivacyPage />);

    expect(
      screen.getByText(/incluidos los nombres de sus clientes/),
    ).toBeInTheDocument();
  });

  it("says masked assistant requests are kept 30 days to improve it", () => {
    render(<PrivacyPage />);

    expect(
      screen.queryByText(/No guardamos ese texto/),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        /Antes de guardarlas reemplazamos los teléfonos, los emails y los nombres de los clientes, salvo un nombre que también sea una palabra común de la agenda/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Las consultas al asistente se borran a los 30 días/),
    ).toBeInTheDocument();
  });
});

describe("legal texts date", () => {
  it("shows the 2026-12-11 update", () => {
    expect(SITE.legalUpdatedAt).toBe("11 de diciembre de 2026");
  });
});
