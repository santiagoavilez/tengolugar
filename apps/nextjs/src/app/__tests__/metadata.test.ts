import { describe, expect, it, vi } from "vitest";

import { generateMetadata } from "../[slug]/page";
import { metadata } from "../layout";
import robots from "../robots";
import sitemap from "../sitemap";

vi.mock("next/font/google", () => ({
  Plus_Jakarta_Sans: () => ({ variable: "" }),
}));
vi.mock("~/trpc/react", () => ({ TRPCReactProvider: () => null }));
vi.mock("~/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "https://tengolugar.example" },
}));
const { activeSlugs } = vi.hoisted(() => ({
  activeSlugs: vi.fn(() => Promise.resolve(["juan-perez"])),
}));
vi.mock("@acme/api", () => ({
  createTRPCClerkContext: () => Promise.resolve({}),
  createCaller: () => ({
    publicBooking: {
      profile: ({ slug }: { slug: string }) =>
        Promise.resolve({ slug, name: "Juan Pérez", bio: "Fades y barba" }),
      activeSlugs,
    },
  }),
}));

describe("link-preview metadata", () => {
  it("resolves relative URLs against the app origin", () => {
    expect(metadata.metadataBase?.href).toBe("https://tengolugar.example/");
    expect(metadata.openGraph).toMatchObject({
      siteName: "Tengo Lugar",
      locale: "es_AR",
      images: [{ url: "/api/og", width: 1200, height: 630 }],
    });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("gives each barber page its own image, title and canonical link", async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "juan-perez" }),
    });

    expect(meta.alternates?.canonical).toBe("/juan-perez");
    expect(meta.openGraph).toMatchObject({
      url: "/juan-perez",
      title: "Juan Pérez | Sacá tu turno",
      siteName: "Tengo Lugar",
      locale: "es_AR",
      images: [{ url: "/api/og/juan-perez", width: 1200, height: 630 }],
    });
  });

  it("keeps crawlers out of the panel and the clients' own booking links", () => {
    expect(robots().rules).toMatchObject({
      allow: ["/", "/api/og"],
      disallow: ["/agenda", "/api", "/reserva"],
    });
    expect(robots().sitemap).toBe("https://tengolugar.example/sitemap.xml");
  });

  it("lists the home page and every active barber page in the sitemap", async () => {
    expect(await sitemap()).toEqual([
      { url: "https://tengolugar.example/" },
      { url: "https://tengolugar.example/juan-perez" },
    ]);
  });

  it("still lists the home page when the barber list cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    activeSlugs.mockRejectedValueOnce(new Error("db down"));
    expect(await sitemap()).toEqual([{ url: "https://tengolugar.example/" }]);
  });

  it("is built per request, never frozen at build time", async () => {
    expect((await import("../sitemap")).dynamic).toBe("force-dynamic");
  });
});
