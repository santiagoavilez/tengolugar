import { existsSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

  it("speaks to barbers who work alone and sends them to the free trial", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    expect(
      screen.getByRole("heading", { level: 1, name: /Llená tus huecos/ }),
    ).toBeInTheDocument();
    const trials = screen.getAllByRole("link", {
      name: "Probar 30 días gratis",
    });
    expect(trials.length).toBeGreaterThan(0);
    for (const cta of trials) expect(cta).toHaveAttribute("href", "/sign-in");
  });

  it("goes from pain to fix: pains, the math, how it works, ownership, pricing, FAQ", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Lo que te pasa entre corte y corte",
      "Hacé la cuenta",
      "Cómo funciona",
      "Tus clientes son tuyos",
      "Probalo como si fueras tu cliente",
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

  it("targets the barber's search in the title", async () => {
    const { metadata } = await loadPage("true");

    expect(metadata.title).toBe("Agenda de turnos para barberos | Tengo Lugar");
    expect(metadata.openGraph?.title).toBe(metadata.title);
  });

  it("hides the testimonials while there are none", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    expect(
      screen.queryByRole("heading", { name: "Lo que dicen los barberos" }),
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

  it("invites to try the demo as a client and as the barber", async () => {
    const { default: HomePage } = await loadPage("true");
    render(<HomePage />);

    expect(
      screen.getByRole("link", { name: "Ver cómo reserva un cliente" }),
    ).toHaveAttribute("href", "/demo");
    expect(screen.getByRole("link", { name: "Ver la demo" })).toHaveAttribute(
      "href",
      "/demo",
    );
    expect(
      screen.getByRole("link", { name: "Probar el panel" }),
    ).toHaveAttribute("href", "/probar");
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
