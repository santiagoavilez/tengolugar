import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactElement } from "react";
import { ImageResponse } from "next/og";

import { createCaller, createTRPCClerkContext } from "@acme/api";

import { photoUrl } from "~/lib/cloudinary";
import { appOrigin, cloudName, linkHost } from "../_components/public-config";

/** What every share-kit image shows about the signed-in barber. */
export interface ShareBarber {
  name: string;
  /** JPG delivery URL, or null without a profile photo. */
  photoUrl: string | null;
  /** Host and slug as a client would type it. */
  link: string;
  /** Absolute public link, for a QR code. */
  url: string;
}

// shortcut: Latin subset only (covers Spanish); add the latin-ext files if a name needs other glyphs.
const FONT_WEIGHTS = [500, 800] as const;
// The renderer needs the font files themselves (`next/font` only serves the browser).
// Next traces `process.cwd()` joins, so the files ship with the deployed function.
export const loadFonts = () =>
  Promise.all(
    FONT_WEIGHTS.map(async (weight) => ({
      name: "Plus Jakarta Sans",
      weight,
      style: "normal" as const,
      data: await readFile(
        join(process.cwd(), `assets/fonts/plus-jakarta-sans-${weight}.woff`),
      ),
    })),
  );

/**
 * A PNG of the signed-in barber's share-kit image, or 404 before onboarding.
 * The barber comes from the session, never from the request.
 */
export async function shareImageResponse(
  size: { width: number; height: number },
  draw: (barber: ShareBarber) => ReactElement | Promise<ReactElement>,
) {
  const me = await createCaller(await createTRPCClerkContext()).account.me();
  if (!me) return new Response(null, { status: 404 });
  const { name, slug, photoPublicId } = me.professional;

  const image = await draw({
    name,
    photoUrl:
      photoPublicId && cloudName
        ? photoUrl({
            cloudName,
            publicId: photoPublicId,
            size: 480,
            format: "jpg",
          })
        : null,
    link: `${linkHost}/${slug}`,
    url: `${appOrigin}/${slug}`,
  });

  return new ImageResponse(image, {
    ...size,
    fonts: await loadFonts(),
    // Private: the image belongs to whoever is signed in. Briefly cached so the download reuses the preview.
    headers: { "Cache-Control": "private, max-age=60" },
  });
}
