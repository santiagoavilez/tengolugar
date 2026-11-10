import { Button } from "@acme/ui/button";

import { waitlistMessage, whatsappUrl } from "~/lib/agenda-day";
import { longDate, timeOf, todayIn } from "~/lib/schedule-exceptions";

export interface WaitlistItem {
  entryId: string;
  clientName: string;
  clientPhone: string;
  startsAt: Date;
  /** Path of the public page with the slot preselected (`/slug?fecha=&hora=`). */
  bookingUrl: string;
}

/**
 * "Avisar a lista de espera": each freed slot paired with each waiting client
 * without push. The button opens the barber's WhatsApp with the message and
 * the booking link, and records it (the pair leaves the list).
 */
export function WaitlistNotices(props: {
  items: WaitlistItem[];
  timeZone: string;
  professionalName: string;
  /** "https://host": the booking link in the message is absolute. */
  origin: string;
  onNotify: (item: WaitlistItem) => void;
}) {
  if (props.items.length === 0) return null;
  return (
    <section
      aria-labelledby="waitlist-title"
      className="space-y-3 rounded-xl border p-4 text-sm"
    >
      <h2 id="waitlist-title" className="font-semibold">
        Avisar a lista de espera
      </h2>
      <ul className="space-y-3">
        {props.items.map((item) => {
          const when = `${longDate(todayIn(item.startsAt, props.timeZone))}, ${timeOf(item.startsAt, props.timeZone)}`;
          const url = whatsappUrl(
            item.clientPhone,
            waitlistMessage({
              clientName: item.clientName,
              professionalName: props.professionalName,
              startsAt: item.startsAt,
              timeZone: props.timeZone,
              bookingLink: `${props.origin}${item.bookingUrl}`,
            }),
          );
          return (
            <li
              key={`${item.entryId}|${item.startsAt.getTime()}`}
              className="space-y-2"
            >
              <div>
                <p className="font-medium">{item.clientName}</p>
                <p className="text-muted-foreground">Se liberó: {when}</p>
              </div>
              {url && (
                <Button asChild variant="outline" className="w-full">
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Avisar por WhatsApp a ${item.clientName} del turno del ${when}`}
                    onClick={() => props.onNotify(item)}
                  >
                    Avisar por WhatsApp
                  </a>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
