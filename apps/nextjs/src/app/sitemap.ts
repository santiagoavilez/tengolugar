import type { MetadataRoute } from "next";

import { createCaller, createTRPCClerkContext } from "@acme/api";

import { appOrigin } from "./agenda/_components/public-config";

// Read per request (crawlers fetch it rarely): never a list frozen at build time.
export const dynamic = "force-dynamic";

const readSlugs = async () => {
  try {
    const caller = createCaller(await createTRPCClerkContext());
    return await caller.publicBooking.activeSlugs();
  } catch (error) {
    // A database blip still serves the home page instead of a 500.
    console.error("sitemap: could not list barber pages", error);
    return [];
  }
};

/** The home page and every barber page a visitor can open. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const slugs = await readSlugs();
  return [
    { url: `${appOrigin}/` },
    ...slugs.map((slug) => ({ url: `${appOrigin}/${slug}` })),
  ];
}
