import { Button } from "@acme/ui/button";

import { reminderMessage, whatsappUrl } from "~/lib/agenda-day";
import { longDate, timeOf, todayIn } from "~/lib/schedule-exceptions";

export interface ReminderItem {
  id: string;
  startsAt: Date;
  clientName: string | null;
  clientPhone: string | null;
  serviceName: string | null;
  professionalName: string;
}

/**
 * "Recordatorios para mandar hoy": today's and tomorrow's clients no push
 * reaches (none, or no hourly run left before the appointment). Each
 * button opens the barber's WhatsApp with the message written and records it.
 */
export function ReminderList(props: {
  reminders: ReminderItem[];
  timeZone: string;
  now: Date;
  onRemind: (id: string) => void;
}) {
  if (props.reminders.length === 0) return null;
  return (
    <section
      aria-labelledby="reminders-title"
      className="space-y-3 rounded-xl border p-4 text-sm"
    >
      <h2 id="reminders-title" className="font-semibold">
        Recordatorios para mandar hoy
      </h2>
      <ul className="space-y-3">
        {props.reminders.map((r) => {
          const service = r.serviceName ?? "Turno";
          const url = whatsappUrl(
            r.clientPhone,
            reminderMessage({
              clientName: r.clientName,
              serviceName: service,
              professionalName: r.professionalName,
              startsAt: r.startsAt,
              timeZone: props.timeZone,
              now: props.now,
            }),
          );
          return (
            <li key={r.id} className="space-y-2">
              <div>
                <p className="font-medium">{r.clientName ?? "Sin nombre"}</p>
                <p className="text-muted-foreground">
                  {service} · {longDate(todayIn(r.startsAt, props.timeZone))},{" "}
                  {timeOf(r.startsAt, props.timeZone)}
                </p>
              </div>
              {url && (
                <Button asChild variant="outline" className="w-full">
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Recordar por WhatsApp a ${r.clientName ?? "este cliente"}`}
                    onClick={() => props.onRemind(r.id)}
                  >
                    Recordar por WhatsApp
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
