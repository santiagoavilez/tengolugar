import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PlaceSection } from "../_components/place-section";

vi.mock("../_components/public-map", () => ({
  PublicMap: ({ address }: { address: string }) => (
    <div data-testid="map-query">{address}</div>
  ),
}));

describe("map locality query", () => {
  it("geocodes the street and locality, and keeps the place name in directions", () => {
    render(
      <PlaceSection
        locationName="Centro"
        locationAddress="Roca 123"
        city="General Roca"
        province="Río Negro"
        mapsApiKey="key"
        mapsMapId="map"
      />,
    );
    // A business name in the geocoding query can pull the pin elsewhere.
    expect(screen.getByTestId("map-query")).toHaveTextContent(
      /^Roca 123, General Roca, Río Negro, Argentina$/,
    );
    const query = "Centro, Roca 123, General Roca, Río Negro, Argentina";
    expect(
      decodeURIComponent(
        screen
          .getByRole("link", { name: "Cómo llegar" })
          .getAttribute("href") ?? "",
      ),
    ).toContain(query);
  });
  it("keeps the legacy geocoding address until both locality fields are supplied", () => {
    render(
      <PlaceSection
        locationName="Centro"
        locationAddress="Roca 123"
        city=""
        province="Río Negro"
        mapsApiKey="key"
        mapsMapId="map"
      />,
    );
    expect(screen.getByTestId("map-query")).toHaveTextContent(/^Roca 123$/);
  });
});
