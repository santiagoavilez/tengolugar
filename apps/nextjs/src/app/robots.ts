import type { MetadataRoute } from "next";

import { appOrigin } from "./agenda/_components/public-config";

// The barber pages are the product's shop window; the panel and the clients' own booking links are not.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      // The preview images live under /api: crawlers that honor robots.txt must reach them.
      allow: ["/", "/api/og"],
      disallow: ["/agenda", "/api", "/reserva"],
    },
    sitemap: `${appOrigin}/sitemap.xml`,
  };
}
