import Image from "next/image";

import { mapsStaticUrl, mapsUrl } from "~/lib/public-booking-links";

/** "Dónde está": the shop on a static map and directions. */
export function PlaceSection(props: {
  locationName: string | null;
  locationAddress: string | null;
  mapsApiKey?: string;
}) {
  const map = mapsStaticUrl(
    props.locationName,
    props.locationAddress,
    props.mapsApiKey,
  );
  const directions = mapsUrl(props.locationName, props.locationAddress);
  // Empty strings count as missing, like the confirmation summary does.
  const place = [props.locationName, props.locationAddress].find(Boolean);
  if (!directions || !place) return null;

  return (
    <section aria-labelledby="place-title" className="space-y-3">
      <h2 id="place-title" className="text-lg font-bold">
        Dónde está
      </h2>
      {map && (
        <Image
          alt={`Mapa de ${place}`}
          src={map}
          width={640}
          height={320}
          unoptimized
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-auto w-full rounded-2xl bg-secondary"
        />
      )}
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-semibold">{place}</span>
          {props.locationName && props.locationAddress && (
            <span className="block truncate text-sm text-muted-foreground">
              {props.locationAddress}
            </span>
          )}
        </span>
        <a
          href={directions}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 shrink-0 items-center rounded-xl border px-4 text-sm font-semibold"
        >
          Cómo llegar
        </a>
      </div>
    </section>
  );
}
