import { longDate, timeOf, todayIn } from "./schedule-exceptions";

/** "Lunes 9 de noviembre · 10:00–10:30" in the barber's zone. */
export const bookingWhen = (
  startsAt: Date,
  endsAt: Date,
  timeZone: string,
): string => {
  const long = longDate(todayIn(startsAt, timeZone));
  return `${long.charAt(0).toUpperCase()}${long.slice(1)} · ${timeOf(startsAt, timeZone)}–${timeOf(endsAt, timeZone)}`;
};

/** Text the client sends the barber once booked ("Hola Manuel! Soy Juan, ..."). */
export const bookingMessage = (args: {
  barberName: string;
  clientName: string;
  serviceName: string;
  startsAt: Date;
  timeZone: string;
}): string => {
  const day = longDate(todayIn(args.startsAt, args.timeZone));
  const time = timeOf(args.startsAt, args.timeZone);
  const first = args.barberName.split(" ")[0] ?? args.barberName;
  return `Hola ${first}! Soy ${args.clientName}, reservé un turno de ${args.serviceName} para el ${day} a las ${time}.`;
};

/** `wa.me` chat with the barber (digits as stored, `549...`); null without a number. */
export const barberWhatsappUrl = (
  whatsapp: string | null,
  text?: string,
): string | null => {
  const digits = whatsapp?.replace(/\D/g, "") ?? "";
  if (!digits) return null;
  return text
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${digits}`;
};

const placeQuery = (
  locationName: string | null,
  locationAddress: string | null,
) => [locationName, locationAddress].filter(Boolean).join(", ");

/** Google Maps search for the shop; null when there is no address. */
export const mapsUrl = (
  locationName: string | null,
  locationAddress: string | null,
): string | null => {
  const query = placeQuery(locationName, locationAddress);
  return query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : null;
};

/** Static map with only the shop marker; the address is geocoded by Google. */
export const mapsStaticUrl = (
  locationName: string | null,
  locationAddress: string | null,
  apiKey?: string,
): string | null => {
  const query = [locationAddress, locationName]
    .find((value) => value?.trim())
    ?.trim();
  if (!query || !apiKey?.trim()) return null;
  const params = new URLSearchParams({
    center: query,
    zoom: "16",
    size: "640x320",
    scale: "2",
    markers: query,
    key: apiKey.trim(),
  });
  params.append("style", "feature:poi|visibility:off");
  params.append("style", "feature:transit|visibility:off");
  return `https://maps.googleapis.com/maps/api/staticmap?${params}`;
};
