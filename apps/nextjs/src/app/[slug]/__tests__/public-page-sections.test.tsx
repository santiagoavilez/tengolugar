import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BarberHeader } from "../_components/barber-header";
import { BookingBar } from "../_components/booking-bar";
import { HoursSection } from "../_components/hours-section";
import { PlaceSection } from "../_components/place-section";

vi.mock("~/lib/maps/google-maps", () => ({
  loadGoogleMaps: vi.fn(() => new Promise(() => undefined)),
}));

const header = (over: Partial<Parameters<typeof BarberHeader>[0]> = {}) =>
  render(
    <BarberHeader
      name="Manuel Pérez"
      bio="Cortes clásicos"
      photoPublicId={null}
      status={{ open: true, label: "Abierto ahora · Cierra a las 20:00" }}
      fromPrice={8000}
      {...over}
    />,
  );

describe("BarberHeader", () => {
  it("shows the status chip, the name, the bio and the starting price", () => {
    header();
    expect(
      screen.getByText("Abierto ahora · Cierra a las 20:00"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Manuel Pérez" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Cortes clásicos")).toBeInTheDocument();
    expect(screen.getByText(/Desde \$\s?8\.000/)).toBeInTheDocument();
  });

  it("shows no price without services", () => {
    header({ fromPrice: null });
    expect(screen.queryByText(/Desde/)).not.toBeInTheDocument();
  });
});

describe("PlaceSection", () => {
  it("shows locality and uses it in directions", () => {
    render(
      <PlaceSection
        locationName="Shop"
        locationAddress="Roca 123"
        city="General Roca"
        province="Río Negro"
      />,
    );
    expect(
      screen.getByText("Roca 123, General Roca, Río Negro"),
    ).toBeInTheDocument();
    expect(
      decodeURIComponent(
        screen
          .getByRole("link", { name: "Cómo llegar" })
          .getAttribute("href") ?? "",
      ),
    ).toContain("Shop, Roca 123, General Roca, Río Negro, Argentina");
  });
  it("shows an interactive map and links to directions", () => {
    render(
      <PlaceSection
        locationName="Barbería Centro"
        locationAddress="Roca 123"
        mapsApiKey="test-key"
        mapsMapId="styled-map"
      />,
    );
    expect(
      screen.getByRole("region", { name: "Mapa de Barbería Centro" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cómo llegar" })).toHaveAttribute(
      "href",
      expect.stringContaining("google.com/maps/search"),
    );
  });
  it("keeps the location and directions without map configuration", () => {
    const { container } = render(
      <PlaceSection locationName="Shop" locationAddress="Roca 123" />,
    );
    expect(screen.getByText("Shop")).toBeInTheDocument();
    expect(screen.getByText("Roca 123")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Cómo llegar" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Mapa de Shop" }),
    ).not.toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
  });
  it("requires a real map ID rather than silently rendering an unstyled map", () => {
    render(
      <PlaceSection
        locationName="Shop"
        locationAddress="Roca 123"
        mapsApiKey="test-key"
        mapsMapId=" "
      />,
    );
    expect(
      screen.queryByRole("region", { name: "Mapa de Shop" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Cómo llegar" }),
    ).toBeInTheDocument();
  });
  it("renders nothing without a place", () => {
    const { container } = render(
      <PlaceSection locationName={null} locationAddress={null} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
describe("HoursSection", () => {
  it("lists every day", () => {
    render(
      <HoursSection
        hours={[{ dayOfWeek: 1, startMinute: 540, endMinute: 1200 }]}
      />,
    );
    expect(screen.getByText("9:00–20:00")).toBeInTheDocument();
    expect(screen.getAllByText("Cerrado")).toHaveLength(6);
  });
});

describe("BookingBar", () => {
  it("offers WhatsApp and the booking jump", () => {
    render(<BookingBar whatsapp="5492984123456" />);
    expect(
      screen.getByRole("link", { name: "Escribir por WhatsApp" }),
    ).toHaveAttribute("href", "https://wa.me/5492984123456");
    expect(
      screen.getByRole("link", { name: "Elegir día y hora" }),
    ).toHaveAttribute("href", "#reservar");
  });

  it("keeps only the booking jump without WhatsApp", () => {
    render(<BookingBar whatsapp={null} />);
    expect(
      screen.queryByRole("link", { name: "Escribir por WhatsApp" }),
    ).not.toBeInTheDocument();
  });
});
