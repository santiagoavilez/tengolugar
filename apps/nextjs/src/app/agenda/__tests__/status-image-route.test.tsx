import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { StatusImage } from "../_components/share/status-image";
import { GET } from "../compartir/estado/route";

const api = vi.hoisted(() => ({ me: vi.fn(), image: vi.fn() }));

vi.mock("~/env", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: "https://turnos.example:8443",
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo",
  },
}));
vi.mock("@acme/api", () => ({
  createTRPCClerkContext: () => Promise.resolve({}),
  createCaller: () => ({ account: { me: api.me } }),
}));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown, options: unknown) {
      api.image(element, options);
    }
  },
}));

describe("status image route", () => {
  beforeEach(() => vi.resetAllMocks());

  it("answers 404 without drawing anything when the user has not onboarded", async () => {
    api.me.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(404);
    expect(api.image).not.toHaveBeenCalled();
  });

  it("draws a 9:16 image with the barber's name, photo and public link", async () => {
    api.me.mockResolvedValue({
      professional: {
        name: "Juan Pérez",
        slug: "juan-perez",
        photoPublicId: "barbers/juan",
      },
    });

    await GET();

    const [element, options] = api.image.mock.calls[0] as [
      React.ReactElement,
      {
        width: number;
        height: number;
        fonts: { name: string; weight: number }[];
        headers: Record<string, string>;
      },
    ];
    expect(options).toMatchObject({ width: 1080, height: 1920 });
    expect(options.fonts.map((font) => [font.name, font.weight])).toEqual([
      ["Plus Jakarta Sans", 500],
      ["Plus Jakarta Sans", 800],
    ]);
    // Each barber gets their own image: a shared cache must never keep it.
    expect(options.headers["Cache-Control"]).toContain("private");

    render(element);
    expect(screen.getByText("Juan Pérez")).toBeInTheDocument();
    expect(
      screen.getByText("turnos.example:8443/juan-perez"),
    ).toBeInTheDocument();
    const photo = screen.getByAltText("Foto de Juan Pérez");
    expect(photo.getAttribute("src")).toContain("f_jpg");
    expect(photo.getAttribute("src")).toContain("barbers/juan");
  });
});

describe("status image", () => {
  it("shows the initials when the barber has no photo", () => {
    render(
      <StatusImage
        name="Juan Pérez"
        photoUrl={null}
        link="turnos.example/juan-perez"
      />,
    );

    expect(screen.getByText("JP")).toBeInTheDocument();
    expect(screen.queryByAltText("Foto de Juan Pérez")).toBeNull();
  });
});
