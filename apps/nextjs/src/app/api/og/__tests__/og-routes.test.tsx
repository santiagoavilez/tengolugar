import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as barber } from "../[slug]/route";
import { OgCard } from "../og-card";
import { GET as brand } from "../route";

const api = vi.hoisted(() => ({ profile: vi.fn(), image: vi.fn() }));

vi.mock("~/env", () => ({
  env: { NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo" },
}));
vi.mock("@acme/api", () => ({
  createTRPCClerkContext: () => Promise.resolve({}),
  createCaller: () => ({ publicBooking: { profile: api.profile } }),
}));
vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown, options: unknown) {
      api.image(element, options);
    }
  },
}));

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const lastImage = () =>
  api.image.mock.calls[0] as [
    React.ReactElement,
    {
      width: number;
      height: number;
      fonts: { name: string; weight: number }[];
      headers: Record<string, string>;
    },
  ];

describe("og image routes", () => {
  beforeEach(() => vi.resetAllMocks());

  it("draws the brand card at 1200x630, public and cacheable", async () => {
    await brand();

    const [element, options] = lastImage();
    expect(options).toMatchObject({ width: 1200, height: 630 });
    expect(options.fonts.map((font) => font.weight)).toEqual([500, 800]);
    expect(options.headers["Cache-Control"]).toContain("public");
    render(element);
    expect(
      screen.getByText("La agenda de turnos para barberos independientes"),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Tengo Lugar")).toHaveAttribute(
      "src",
      expect.stringMatching(/^data:image\/svg\+xml;base64,.+/),
    );
  });

  it("draws the barber's photo and name, the photo as JPG", async () => {
    api.profile.mockResolvedValue({
      name: "Juan Pérez",
      photoPublicId: "barbers/juan",
    });

    await barber(new Request("http://x"), params("juan-perez"));

    expect(api.profile).toHaveBeenCalledWith({ slug: "juan-perez" });
    const [element, options] = lastImage();
    expect(options).toMatchObject({ width: 1200, height: 630 });
    render(element);
    expect(screen.getByText("Juan Pérez")).toBeInTheDocument();
    const photo = screen.getByAltText("Foto de Juan Pérez");
    expect(photo.getAttribute("src")).toContain("res.cloudinary.com/demo/");
    expect(photo.getAttribute("src")).toContain("f_jpg");
    expect(photo.getAttribute("src")).toContain("barbers/juan");
  });

  it("answers 404 without drawing for an unknown or malformed slug", async () => {
    const { TRPCError } = await import("@trpc/server");
    api.profile.mockRejectedValue(new TRPCError({ code: "NOT_FOUND" }));

    const response = await barber(new Request("http://x"), params("nadie"));

    expect(response.status).toBe(404);
    expect(api.image).not.toHaveBeenCalled();
  });
});

describe("og card", () => {
  it("shows the initials when the barber has no photo", () => {
    render(
      <OgCard logo="data:," barber={{ name: "Juan Pérez", photoUrl: null }} />,
    );
    expect(screen.queryByAltText("Foto de Juan Pérez")).toBeNull();
    expect(screen.getByText("JP")).toBeInTheDocument();
  });
});
