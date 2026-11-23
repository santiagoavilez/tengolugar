import type { CSSProperties } from "react";
import { BellIcon } from "lucide-react";

import { cn } from "@acme/ui";

interface Slot {
  time: string;
  service: string;
  client?: string;
  /** The empty slot a client just took from the professional's link. */
  justBooked?: boolean;
  kind?: "free" | "blocked";
}

// Example names and times, labelled as an example in the caption.
const SLOTS: Slot[] = [
  { time: "9:00", service: "Semipermanente", client: "Sofi" },
  { time: "9:30", service: "Perfilado de cejas", client: "Caro" },
  {
    time: "10:00",
    service: "Lifting de pestañas",
    client: "Lucía",
    justBooked: true,
  },
  { time: "10:30", service: "Color y brushing", client: "Vale" },
  { time: "11:15", service: "Bloqueado", kind: "blocked" },
  { time: "12:00", service: "Libre", kind: "free" },
];

/** A professional's morning as agenda slots, with the gap that filled itself. */
export function DayRail(props: { className?: string }) {
  return (
    <figure className={props.className}>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
        {SLOTS.map((slot, i) => (
          <li
            key={slot.time}
            // The slots arrive as a list, after the hero copy.
            style={{ "--rise-delay": `${400 + i * 70}ms` } as CSSProperties}
            className={cn(
              "landing-rise relative flex min-h-28 flex-col rounded-xl p-3",
              slot.kind === undefined && "bg-background text-foreground",
              slot.kind === "blocked" && "bg-white/10 text-white/70",
              slot.kind === "free" &&
                "border border-dashed border-white/40 text-white/75",
              slot.justBooked &&
                "ring-2 ring-[hsl(var(--mint))] ring-offset-2 ring-offset-[hsl(var(--night))]",
            )}
          >
            <span className="text-2xl font-extrabold tabular-nums tracking-tight">
              {slot.time}
            </span>
            <span className="mt-auto text-sm font-semibold">
              {slot.service}
            </span>
            {slot.client && (
              <span className="text-sm text-muted-foreground">
                {slot.client}
              </span>
            )}
            {slot.justBooked && (
              // The same slot while it was still free; it wipes away when the
              // client books (only with motion: see globals.css).
              <span
                aria-hidden="true"
                className="day-rail-free absolute inset-0 flex-col rounded-xl border border-dashed border-white/40 bg-[hsl(var(--night))] p-3 text-white/75"
              >
                <span className="text-2xl font-extrabold tabular-nums tracking-tight">
                  {slot.time}
                </span>
                <span className="mt-auto text-sm font-semibold">Libre</span>
              </span>
            )}
            {slot.justBooked && (
              <span className="day-rail-notice absolute -top-3 right-2 flex items-center gap-1 rounded-full bg-primary px-2 py-1 text-xs font-bold text-primary-foreground shadow-lg">
                <BellIcon aria-hidden="true" className="size-3" />
                Nuevo turno
              </span>
            )}
          </li>
        ))}
      </ol>
      <figcaption className="mt-4 text-sm text-white/70">
        Ejemplo de una mañana en tu agenda: el turno de las 10:00 lo reservó un
        cliente desde tu link, mientras atendías.
      </figcaption>
    </figure>
  );
}
