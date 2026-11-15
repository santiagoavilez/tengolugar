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
  beforeEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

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

  describe("barber image", () => {
    const profile = { name: "Juan Pérez", photoPublicId: "barbers/juan" };
    const draw = async () => {
      api.profile.mockResolvedValue(profile);
      await barber(new Request("http://x"), params("juan-perez"));
      render(lastImage()[0]);
    };

    it("draws the barber's name and photo, asked to Cloudinary as JPG", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "image/jpeg" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      await draw();

      expect(api.profile).toHaveBeenCalledWith({ slug: "juan-perez" });
      expect(lastImage()[1]).toMatchObject({ width: 1200, height: 630 });
      const url = (fetchMock.mock.calls[0] as [string])[0];
      expect(url).toContain("res.cloudinary.com/demo/");
      expect(url).toContain("f_jpg");
      expect(url).toContain("barbers/juan");
      expect(screen.getByText("Juan Pérez")).toBeInTheDocument();
      expect(screen.getByAltText("Foto de Juan Pérez")).toHaveAttribute(
        "src",
        "data:image/jpeg;base64,AQID",
      );
    });

    it("falls back to the initials when Cloudinary answers an error", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
      );

      await draw();

      expect(screen.queryByAltText("Foto de Juan Pérez")).toBeNull();
      expect(screen.getByText("JP")).toBeInTheDocument();
    });

    it("falls back to the initials when the photo cannot be fetched", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));

      await draw();

      expect(screen.queryByAltText("Foto de Juan Pérez")).toBeNull();
      expect(screen.getByText("JP")).toBeInTheDocument();
    });
  });

  it.each(["NOT_FOUND", "BAD_REQUEST"] as const)(
    "answers 404 without drawing when the profile lookup says %s (unknown or malformed slug)",
    async (code) => {
      const { TRPCError } = await import("@trpc/server");
      api.profile.mockRejectedValue(new TRPCError({ code }));

      const response = await barber(new Request("http://x"), params("nadie"));

      expect(response.status).toBe(404);
      expect(api.image).not.toHaveBeenCalled();
    },
  );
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
