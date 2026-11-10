import { whatsappUrl } from "~/lib/agenda-day";
import { longDate, todayIn } from "~/lib/schedule-exceptions";

export interface ClientItem {
  name: string;
  phone: string | null;
  bookings: number;
  lastStartsAt: Date;
}

/** Everyone who booked with the barber: the name and number they used. */
export function ClientList(props: { clients: ClientItem[]; timeZone: string }) {
  return (
    <section aria-labelledby="clients-title" className="space-y-3 text-sm">
      <h2 id="clients-title" className="font-semibold">
        Tus clientes
      </h2>
      {props.clients.length === 0 ? (
        <p className="text-muted-foreground">
          Todavía no tenés clientes. Aparecen acá cuando alguien reserva.
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {props.clients.map((c) => {
            const url = whatsappUrl(c.phone);
            return (
              <li
                key={`${c.phone ?? ""}|${c.name}`}
                className="flex items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.name}</p>
                  <p className="text-muted-foreground">
                    {c.bookings === 1 ? "1 turno" : `${c.bookings} turnos`} ·
                    último: {longDate(todayIn(c.lastStartsAt, props.timeZone))}
                  </p>
                </div>
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`WhatsApp de ${c.name}: ${c.phone}`}
                    className="shrink-0 font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {c.phone}
                  </a>
                ) : (
                  <span className="shrink-0 text-muted-foreground">
                    Sin número
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
