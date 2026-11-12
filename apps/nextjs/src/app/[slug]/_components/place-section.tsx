import { mapsUrl, placeQuery } from "~/lib/public-booking-links";
import { PublicMap } from "./public-map";

/** Location details stay available when the interactive map is unavailable. */
export function PlaceSection(props: {
  locationName: string | null;
  locationAddress: string | null;
  city?: string | null;
  province?: string | null;
  mapsApiKey?: string;
  mapsMapId?: string;
}) {
  const address = [props.locationAddress, props.locationName]
    .find((value) => value?.trim())
    ?.trim();
  const directions = mapsUrl(
    props.locationName,
    props.locationAddress,
    props.city,
    props.province,
  );
  const displayAddress = [props.locationAddress, props.city, props.province]
    .filter(Boolean)
    .join(", ");
  const mapAddress =
    props.city?.trim() && props.province?.trim()
      ? // No place name: a business name can pull the geocoded pin elsewhere.
        placeQuery(null, props.locationAddress, props.city, props.province)
      : address;
  // Empty strings count as missing, like the confirmation summary does.
  const place = [props.locationName, props.locationAddress].find(Boolean);
  if (!address || !directions || !place) return null;

  return (
    <section aria-labelledby="place-title" className="space-y-3">
      <h2 id="place-title" className="text-lg font-bold">
        Dónde está
      </h2>
      {props.mapsApiKey?.trim() && props.mapsMapId?.trim() && (
        <PublicMap
          address={mapAddress ?? address}
          title={place}
          apiKey={props.mapsApiKey.trim()}
          mapId={props.mapsMapId.trim()}
        />
      )}
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block font-semibold">{place}</span>
          {((!!props.locationName && !!props.locationAddress) ||
            !!props.city ||
            !!props.province) && (
            <span className="block truncate text-sm text-muted-foreground">
              {displayAddress}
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
