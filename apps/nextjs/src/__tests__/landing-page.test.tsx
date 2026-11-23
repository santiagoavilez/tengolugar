import { existsSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TRIAL_HREF } from "~/app/_components/landing/create-agenda";

const env = vi.hoisted(() => {
  const value: { WHATSAPP_BOOKING_CODE?: string } = {};
  return value;
});
vi.mock("~/env", () => ({ env }));

// The page reads the flag when the module loads, as the build does.
const loadPage = async (flag: string | undefined) => {
  env.WHATSAPP_BOOKING_CODE = flag;
  vi.resetModules();
  return import("~/app/page");
};

describe("landing page", () => {
  beforeEach(() => {
    env.WHATSAPP_BOOKING_CODE = "true";
  });

  it("speaks to any professional who works with appointments and sends them to the free trial", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Dejá de agendar turnos por WhatsApp",
      }),
    ).toBeInTheDocument();
    const trials = screen.getAllByRole("link", {
      name: "Crear mi agenda gratis",
    });
    expect(trials.length).toBeGreaterThan(0);
    for (const cta of trials) expect(cta).toHaveAttribute("href", TRIAL_HREF);
  });

  it("goes from pain to proof: pains, the demo, how it works, ownership, the math, pricing, FAQ", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Lo que te pasa entre turno y turno",
      "Probalo como si fueras tu cliente",
      "Cómo funciona",
      "Tus clientes son tuyos",
      "Hacé la cuenta",
      "Precio",
      "Preguntas frecuentes",
      "Quién está detrás",
    ]);
  });

  it("lists each feature once, and the WhatsApp reminder only while it is on", async () => {
    const on = await loadPage("true");
    const { unmount } = render(<on.default />);
    expect(
      screen.getAllByText("Recordatorio por WhatsApp el día anterior"),
    ).toHaveLength(1);
    expect(on.metadata.description).toMatch(/recordatorio por WhatsApp/);
    unmount();

    const off = await loadPage(undefined);
    render(<off.default />);
    expect(screen.queryByText(/Recordatorio por WhatsApp/)).toBeNull();
    expect(
      screen.getByText("Recordatorio el día anterior"),
    ).toBeInTheDocument();
    expect(off.metadata.description).not.toMatch(/WhatsApp/);
  });

  it("targets an online agenda with WhatsApp reminders in the title, for every trade", async () => {
    const { metadata } = await loadPage("true");

    expect(metadata.title).toBe(
      "Tengo Lugar · Agenda online con recordatorios por WhatsApp",
    );
    expect(metadata.description).toBe(
      "Tus clientes reservan solos desde tu link y reciben un recordatorio por WhatsApp. Para uñas, pestañas, peluquería y estética. 30 días gratis.",
    );
    expect(metadata.openGraph?.title).toBe(metadata.title);
    expect(metadata.openGraph?.description).toBe(metadata.description);

    const off = await loadPage(undefined);
    expect(off.metadata.title).toBe(
      "Tengo Lugar · Agenda online con recordatorios",
    );
  });

  it("hides the testimonials while there are none", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    expect(
      screen.queryByRole("heading", { name: "Lo que dicen quienes lo usan" }),
    ).toBeNull();
  });

  it("links the terms and the privacy policy from the footer", async () => {
    const { default: HomePage } = await loadPage("true");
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

  it("invites to try the demo as a client and as the barber, with one label per destination", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    const demos = screen.getAllByRole("link", {
      name: "Ver cómo reserva un cliente",
    });
    expect(demos.length).toBeGreaterThan(1);
    for (const link of demos) expect(link).toHaveAttribute("href", "/demo");
    expect(
      screen.getByRole("link", { name: "Ver la agenda de Vicky" }),
    ).toHaveAttribute("href", "/probar");
    expect(screen.queryByRole("link", { name: "Ver la demo" })).toBeNull();
  });

  it("shows real demo screenshots in the phone mockups, each with alt text", async () => {
    const { default: HomePage } = await loadPage("true");
    const { container } = render(<HomePage />);

    const images = [...container.querySelectorAll("img")];
    for (const shot of ["page", "booking", "agenda", "notifications"]) {
      expect(
        images.some((img) =>
          decodeURIComponent(img.getAttribute("src") ?? "").includes(
            `/landing/${shot}.png`,
          ),
        ),
        shot,
      ).toBe(true);
      expect(existsSync(`public/landing/${shot}.png`), shot).toBe(true);
    }
    for (const img of images)
      expect(img.getAttribute("alt"), img.getAttribute("src") ?? "").not.toBe(
        "",
      );
  });
});
