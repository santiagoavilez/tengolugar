import { Input } from "@acme/ui/input";

import { whatsappUrl } from "~/lib/agenda-day";
import { longDate, todayIn } from "~/lib/schedule-exceptions";

export interface ClientItem {
  key: string;
  name: string;
  phone: string | null;
  bookings: number;
  lastStartsAt: Date;
}

/** Everyone who booked with the barber: the name and number they used. */
export function ClientList(props: {
  clients: ClientItem[];
  timeZone: string;
  search: string;
  onSearch: (search: string) => void;
  onSelect: (client: ClientItem) => void;
}) {
  const normalized = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const query = props.search.trim();
  const digits = query.replace(/\D/g, "");
  const clients = props.clients.filter(
    (client) =>
      !query ||
      normalized(client.name).includes(normalized(query)) ||
      (!!digits && (client.phone ?? "").replace(/\D/g, "").includes(digits)),
  );
  return (
    <section
      aria-labelledby="clients-title"
      className="flex flex-col gap-3 text-sm"
    >
      <h2 id="clients-title" className="font-semibold">
        Tus clientes
      </h2>
      <Input
        type="search"
        aria-label="Buscar por nombre o WhatsApp"
        placeholder="Buscar por nombre o WhatsApp"
        value={props.search}
        onChange={(event) => props.onSearch(event.target.value)}
      />
      {props.clients.length === 0 ? (
        <p className="text-muted-foreground">
          Todavía no tenés clientes. Aparecen acá cuando alguien reserva.
        </p>
      ) : clients.length === 0 ? (
        <p className="text-muted-foreground">
          No encontramos clientes con esa búsqueda
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {clients.map((c) => {
            const url = whatsappUrl(c.phone);
            return (
              <li
                key={c.key}
                className="flex items-center justify-between gap-3 p-4"
              >
                <button
                  type="button"
                  aria-label={`Ver ficha de ${c.name}`}
                  onClick={() => props.onSelect(c)}
                  className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block text-muted-foreground">
                    {c.bookings === 1 ? "1 turno" : `${c.bookings} turnos`} ·
                    último: {longDate(todayIn(c.lastStartsAt, props.timeZone))}
                  </span>
                </button>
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
