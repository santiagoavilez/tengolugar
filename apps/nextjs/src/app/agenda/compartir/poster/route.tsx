import QRCode from "qrcode";

import { PosterImage } from "../../_components/share/poster-image";
import { shareImageResponse } from "../share-image-response";

// shortcut: A4 at 150 dpi, sharp enough for a counter poster; double both for 300 dpi if a print shop asks.
const A4 = { width: 1240, height: 1754 };

/** The signed-in barber's printable poster (PNG): name, photo and a QR to the public link. */
export const GET = () =>
  shareImageResponse(A4, async (barber) => (
    <PosterImage
      name={barber.name}
      photoUrl={barber.photoUrl}
      qrDataUrl={await QRCode.toDataURL(barber.url, { width: 720, margin: 0 })}
      link={barber.link}
    />
  ));
