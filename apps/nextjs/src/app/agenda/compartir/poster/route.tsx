import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import QRCode from "qrcode";

import { createCaller, createTRPCClerkContext } from "@acme/api";

import { photoUrl } from "~/lib/cloudinary";
import {
  appOrigin,
  cloudName,
  linkHost,
} from "../../_components/public-config";
import { PosterImage } from "../../_components/share/poster-image";

// shortcut: A4 at 150 dpi, sharp enough for a counter poster; double both for 300 dpi if a print shop asks.
const A4 = { width: 1240, height: 1754 };

// shortcut: Latin subset only (covers Spanish); add the latin-ext files if a name needs other glyphs.
const FONT_WEIGHTS = [500, 800] as const;
// The renderer needs the font files themselves (`next/font` only serves the browser).
// Next traces `process.cwd()` joins, so the files ship with the deployed function.
const loadFonts = () =>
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

/** The signed-in barber's printable poster (PNG): name, photo and a QR to the public link. */
export async function GET() {
  const me = await createCaller(await createTRPCClerkContext()).account.me();
  if (!me) return new Response(null, { status: 404 });
  const { name, slug, photoPublicId } = me.professional;

  const qrDataUrl = await QRCode.toDataURL(`${appOrigin}/${slug}`, {
    width: 720,
    margin: 0,
  });
  // The renderer cannot decode WebP or AVIF, which `f_auto` may serve.
  const photo =
    photoPublicId && cloudName
      ? photoUrl({ cloudName, publicId: photoPublicId, size: 480 }).replace(
          "f_auto",
          "f_jpg",
        )
      : null;

  return new ImageResponse(
    <PosterImage
      name={name}
      photoUrl={photo}
      qrDataUrl={qrDataUrl}
      link={`${linkHost}/${slug}`}
    />,
    {
      ...A4,
      fonts: await loadFonts(),
      // Private: the poster belongs to whoever is signed in. Briefly cached so the download reuses the preview.
      headers: { "Cache-Control": "private, max-age=60" },
    },
  );
}
