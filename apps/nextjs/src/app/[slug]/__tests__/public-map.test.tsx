import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PublicMap } from "../_components/public-map";

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  geocode: vi.fn(),
  map: vi.fn(),
  marker: vi.fn(),
  clear: vi.fn(),
}));
vi.mock("~/lib/maps/google-maps", () => ({ loadGoogleMaps: mocks.load }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.geocode.mockResolvedValue({
    results: [{ geometry: { location: { lat: () => -31, lng: () => -64 } } }],
  });
  mocks.map.mockImplementation(function () {
    return {};
  });
  mocks.marker.mockImplementation(function () {
    return { map: {} };
  });
  mocks.load.mockResolvedValue({
    importLibrary: vi.fn((name: string) => {
      if (name === "maps") return Promise.resolve({ Map: mocks.map });
      if (name === "marker")
        return Promise.resolve({ AdvancedMarkerElement: mocks.marker });
      return Promise.resolve({
        Geocoder: class {
          geocode = mocks.geocode;
        },
      });
    }),
    event: { clearInstanceListeners: mocks.clear },
  });
});

describe("PublicMap", () => {
  it("geocodes once in StrictMode and displays an interactive map with its configured map ID", async () => {
    const { unmount } = render(
      <StrictMode>
        <PublicMap
          address="Roca 123, Córdoba, Argentina"
          title="Shop"
          apiKey="test-key"
          mapId="styled-map"
        />
      </StrictMode>,
    );
    await waitFor(() => expect(mocks.map).toHaveBeenCalledTimes(1));
    expect(mocks.geocode).toHaveBeenCalledTimes(1);
    expect(mocks.geocode).toHaveBeenCalledWith({
      address: "Roca 123, Córdoba, Argentina",
    });
    expect(mocks.map.mock.calls[0]?.[1]).toMatchObject({
      mapId: "styled-map",
      zoom: 16,
      clickableIcons: false,
    });
    expect(mocks.marker).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Cargando mapa…")).not.toBeInTheDocument();
    unmount();
    expect(mocks.clear).toHaveBeenCalledTimes(1);
  });
  it("shows a useful fallback if the API or geocoder fails", async () => {
    mocks.load.mockRejectedValueOnce(new Error("network"));
    const view = render(
      <PublicMap
        address="Roca 123"
        title="Shop"
        apiKey="test-key"
        mapId="styled-map"
      />,
    );
    await screen.findByText(/No se pudo cargar el mapa/);
    expect(mocks.map).not.toHaveBeenCalled();
    view.unmount();
    mocks.geocode.mockRejectedValueOnce(new Error("ZERO_RESULTS"));
    render(
      <PublicMap
        address="Invalid"
        title="Shop"
        apiKey="test-key"
        mapId="styled-map"
      />,
    );
    await screen.findByText(/No se pudo cargar el mapa/);
    expect(mocks.map).not.toHaveBeenCalled();
  });

  it("does not create a map when a pending geocode resolves after unmount", async () => {
    let finish!: (value: { results: unknown[] }) => void;
    mocks.geocode.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const view = render(
      <PublicMap
        address="Roca 123"
        title="Shop"
        apiKey="test-key"
        mapId="styled-map"
      />,
    );
    await waitFor(() => expect(mocks.geocode).toHaveBeenCalledTimes(1));
    view.unmount();
    finish({
      results: [{ geometry: { location: { lat: () => -31, lng: () => -64 } } }],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.map).not.toHaveBeenCalled();
  });
});
