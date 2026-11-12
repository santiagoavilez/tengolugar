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

/** Google Maps iframe for the shop (no API key); null when there is no address. */
export const mapsEmbedUrl = (
  locationName: string | null,
  locationAddress: string | null,
): string | null => {
  const query = placeQuery(locationName, locationAddress);
  return query
    ? `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`
    : null;
};
