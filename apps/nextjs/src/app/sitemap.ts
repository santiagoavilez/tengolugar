import type { MetadataRoute } from "next";

import { createCaller, createTRPCClerkContext } from "@acme/api";

import { appOrigin } from "./agenda/_components/public-config";

/** The home page and every active barber page, read per request (crawlers fetch it rarely). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const caller = createCaller(await createTRPCClerkContext());
  const slugs = await caller.publicBooking.activeSlugs();
  return [
    { url: `${appOrigin}/` },
    ...slugs.map((slug) => ({ url: `${appOrigin}/${slug}` })),
  ];
}
