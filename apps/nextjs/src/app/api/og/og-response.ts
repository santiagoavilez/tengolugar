import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactElement } from "react";
import { ImageResponse } from "next/og";

import { loadFonts } from "~/app/agenda/compartir/share-image-response";
import { OG_SIZE } from "./og-card";

// Next traces `process.cwd()` joins, so the file ships with the deployed function.
const loadLogo = async () =>
  `data:image/svg+xml;base64,${(
    await readFile(
      join(process.cwd(), "assets/brand/tengolugar-horizontal-blanco.svg"),
    )
  ).toString("base64")}`;

/** A 1200x630 PNG for link previews. Public: crawlers carry no session. */
export async function ogImageResponse(draw: (logo: string) => ReactElement) {
  return new ImageResponse(draw(await loadLogo()), {
    ...OG_SIZE,
    fonts: await loadFonts(),
    // Crawlers and CDNs reuse it; a new photo shows after an hour.
    headers: {
      "Cache-Control":
        "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
