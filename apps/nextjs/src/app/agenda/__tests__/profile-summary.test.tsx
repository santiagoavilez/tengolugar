import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProfileSummary } from "../_components/profile-summary";

const base = {
  name: "Juan Pérez",
  slug: "juan-perez",
  timezone: "America/Argentina/Buenos_Aires",
  linkHost: "turnobarberia.com",
  locationName: null,
  locationAddress: null,
};

describe("profile summary", () => {
  it("renders name, public link, timezone and location", () => {
    render(
      <ProfileSummary
        {...base}
        locationName="Barbería Juan"
        locationAddress="Mitre 123"
      />,
    );

    expect(screen.getByText("Juan Pérez")).toBeInTheDocument();
    expect(
      screen.getByText("turnobarberia.com/juan-perez"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("America/Argentina/Buenos_Aires"),
    ).toBeInTheDocument();
    expect(screen.getByText("Barbería Juan, Mitre 123")).toBeInTheDocument();
  });

  it("falls back when there is no shop loaded", () => {
    render(<ProfileSummary {...base} />);

    expect(screen.getByText("Sin local cargado")).toBeInTheDocument();
  });
});
