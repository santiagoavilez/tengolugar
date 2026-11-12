import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProfileSummary } from "../_components/profile-summary";

const base = {
  name: "Juan Pérez",
  slug: "juan-perez",
  linkHost: "turnobarberia.com",
  whatsapp: "5492984123456",
  photoPublicId: "dev/professionals/user_1/abc",
  cloudName: "demo",
  bio: "Cortes clásicos y barba",
  locationName: null,
  locationAddress: "Mitre 123",
};

describe("profile summary", () => {
  it("shows city and province with the street", () => {
    render(
      <ProfileSummary {...base} city="General Roca" province="Río Negro" />,
    );
    expect(
      screen.getByText("Mitre 123, General Roca, Río Negro"),
    ).toBeInTheDocument();
  });
  it("renders photo, name, link, WhatsApp, shop and bio", () => {
    render(<ProfileSummary {...base} locationName="Barbería Juan" />);

    expect(screen.getByAltText("Foto de Juan Pérez")).toHaveAttribute(
      "src",
      "https://res.cloudinary.com/demo/image/upload/c_fill,g_face,w_320,h_320,f_auto,q_auto/dev/professionals/user_1/abc",
    );
    expect(screen.getByText("Juan Pérez")).toBeInTheDocument();
    expect(
      screen.getByText("turnobarberia.com/juan-perez"),
    ).toBeInTheDocument();
    expect(screen.getByText("+54 9 2984123456")).toBeInTheDocument();
    expect(screen.getByText("Barbería Juan, Mitre 123")).toBeInTheDocument();
    expect(screen.getByText("Cortes clásicos y barba")).toBeInTheDocument();
    expect(screen.queryByText("Zona horaria")).toBeNull();
  });

  it("says the barber works from home when there is no shop name", () => {
    render(<ProfileSummary {...base} />);

    expect(screen.getByText("Atendés en tu domicilio")).toBeInTheDocument();
    expect(screen.getByText("Mitre 123")).toBeInTheDocument();
  });

  it("treats an empty shop name as missing", () => {
    render(<ProfileSummary {...base} locationName="" />);

    expect(screen.getByText("Atendés en tu domicilio")).toBeInTheDocument();
    expect(screen.queryByText("Sin local cargado")).toBeNull();
  });

  it("copes with accounts created before photo, WhatsApp and address existed", () => {
    render(
      <ProfileSummary
        {...base}
        photoPublicId={null}
        whatsapp={null}
        bio={null}
        locationAddress={null}
      />,
    );

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Sin local cargado")).toBeInTheDocument();
  });
});
