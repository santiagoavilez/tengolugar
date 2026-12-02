import { normalizeArgentineWhatsapp } from "@acme/db";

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

export const normalizedWhatsappUrl = (phone: string | null, text?: string) =>
  barberWhatsappUrl(phone ? normalizeArgentineWhatsapp(phone) : null, text);

export const lateDepositClientMessage = (
  clientName: string,
  startsAt: Date,
  timeZone: string,
) => {
  const when = `${longDate(todayIn(startsAt, timeZone))} a las ${timeOf(startsAt, timeZone)}`;
  const greeting = clientName.length ? `Hola ${clientName}` : "Hola";
  return `${greeting}, vi que transferiste la seña pero el turno del ${when} ya estaba tomado. ¿Te devuelvo la plata o te paso otro horario?`;
};

export const rejectedDepositClientMessage = (
  clientName: string,
  startsAt: Date,
  timeZone: string,
  bookingLink: string,
) => {
  const when = `${longDate(todayIn(startsAt, timeZone))} a las ${timeOf(startsAt, timeZone)}`;
  const greeting = clientName.length ? `Hola ${clientName}` : "Hola";
  return `${greeting}, no me llegó la seña del turno del ${when}, así que no pude reservarlo. Si querés, sacá un turno nuevo desde ${bookingLink}.`;
};

export const placeQuery = (
  locationName: string | null,
  locationAddress: string | null,
  city?: string | null,
  province?: string | null,
) =>
  [
    locationName,
    locationAddress,
    ...(city?.trim() && province?.trim() ? [city, province, "Argentina"] : []),
  ]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(", ");

/** Google Maps search for the shop; null when there is no address. */
export const mapsUrl = (
  locationName: string | null,
  locationAddress: string | null,
  city?: string | null,
  province?: string | null,
): string | null => {
  const query = placeQuery(locationName, locationAddress, city, province);
  return query
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    : null;
};
