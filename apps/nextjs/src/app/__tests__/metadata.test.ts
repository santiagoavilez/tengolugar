import { describe, expect, it, vi } from "vitest";

import { generateMetadata } from "../[slug]/page";
import { metadata } from "../layout";
import robots from "../robots";

vi.mock("next/font/google", () => ({
  Plus_Jakarta_Sans: () => ({ variable: "" }),
}));
vi.mock("~/trpc/react", () => ({ TRPCReactProvider: () => null }));
vi.mock("~/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "https://tengolugar.example" },
}));
vi.mock("@acme/api", () => ({
  createTRPCClerkContext: () => Promise.resolve({}),
  createCaller: () => ({
    publicBooking: {
      profile: ({ slug }: { slug: string }) =>
        Promise.resolve({ slug, name: "Juan Pérez", bio: "Fades y barba" }),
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
  });
});
