import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PosterImage } from "../_components/share/poster-image";
import { GET } from "../compartir/poster/route";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  toDataURL: vi.fn(),
  image: vi.fn(),
}));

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
vi.mock("qrcode", () => ({ default: { toDataURL: api.toDataURL } }));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown, options: unknown) {
      api.image(element, options);
    }
  },
}));

describe("poster route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.toDataURL.mockResolvedValue("data:image/png;base64,QR");
  });

  it("answers 404 without drawing anything when the user has not onboarded", async () => {
    api.me.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(404);
    expect(api.toDataURL).not.toHaveBeenCalled();
    expect(api.image).not.toHaveBeenCalled();
  });

  it("draws an A4 poster whose QR points to the barber's public link", async () => {
    api.me.mockResolvedValue({
      professional: {
        name: "Juan Pérez",
        slug: "juan-perez",
        photoPublicId: "barbers/juan",
      },
    });

    await GET();

    expect(api.toDataURL).toHaveBeenCalledWith(
      "https://turnos.example:8443/juan-perez",
      expect.anything(),
    );
    const [element, options] = api.image.mock.calls[0] as [
      React.ReactElement,
      {
        width: number;
        height: number;
        fonts: { name: string; weight: number; data: Buffer }[];
      },
    ];
    expect(options).toMatchObject({ width: 1240, height: 1754 });
    // The brand typeface, as real font files: without them the renderer falls back to its own font.
    expect(options.fonts.map((font) => [font.name, font.weight])).toEqual([
      ["Plus Jakarta Sans", 500],
      ["Plus Jakarta Sans", 800],
    ]);
    for (const font of options.fonts)
      expect(font.data.subarray(0, 4).toString()).toBe("wOFF");

    render(element);
    expect(screen.getByText("Juan Pérez")).toBeInTheDocument();
    expect(
      screen.getByText("turnos.example:8443/juan-perez"),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Código QR")).toHaveAttribute(
      "src",
      "data:image/png;base64,QR",
    );
    // The image renderer cannot decode WebP or AVIF, so the photo is asked as JPG.
    const photo = screen.getByAltText("Foto de Juan Pérez");
    expect(photo.getAttribute("src")).toContain("res.cloudinary.com/demo/");
    expect(photo.getAttribute("src")).toContain("f_jpg");
    expect(photo.getAttribute("src")).toContain("barbers/juan");
  });
});

describe("poster image", () => {
  it("shows the initials when the barber has no photo", () => {
    render(
      <PosterImage
        name="Juan Pérez"
        photoUrl={null}
        qrDataUrl="data:image/png;base64,QR"
        link="turnos.example/juan-perez"
      />,
    );

    expect(screen.getByText("JP")).toBeInTheDocument();
    expect(screen.queryByAltText("Foto de Juan Pérez")).toBeNull();
  });
});
