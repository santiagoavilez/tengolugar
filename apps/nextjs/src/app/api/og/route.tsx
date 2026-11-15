import { OgCard } from "./og-card";
import { ogImageResponse } from "./og-response";

/** The product's own link-preview image (landing and every page without a barber). */
export const GET = () => ogImageResponse((logo) => <OgCard logo={logo} />);
