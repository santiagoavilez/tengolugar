import { cn } from "@acme/ui";

import type { BookingDay, SlotGroup } from "~/lib/public-booking-days";
import { formatDuration, formatPrice } from "~/lib/service-format";

const CHOICE =
  "rounded-xl border bg-background text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const SELECTED = "border-primary bg-primary text-primary-foreground shadow";

export interface ServiceChoice {
  id: string;
  name: string;
  durationMin: number;
  price: number;
}

/** Step 1: cards with name, duration and price (ARS). */
export function ServicePicker(props: {
  services: ServiceChoice[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Servicio" className="grid gap-2">
      {props.services.map((service) => {
        const selected = service.id === props.selectedId;
        return (
          <button
            key={service.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => props.onSelect(service.id)}
            className={cn(
              CHOICE,
              "flex items-center justify-between gap-3 px-4 py-3",
              selected ? SELECTED : "hover:bg-accent",
            )}
          >
            <span>
              <span className="block font-medium">{service.name}</span>
              <span
                className={cn(
                  "block text-sm",
                  selected
                    ? "text-primary-foreground/80"
                    : "text-muted-foreground",
                )}
              >
                {formatDuration(service.durationMin)}
              </span>
            </span>
            <span className="font-semibold">{formatPrice(service.price)}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Step 2: the next days as horizontal chips. */
export function DayPicker(props: {
  days: BookingDay[];
  selected: string;
  onSelect: (date: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Día"
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
    >
      {props.days.map((day) => {
        const selected = day.date === props.selected;
        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={selected}
            onClick={() => props.onSelect(day.date)}
            className={cn(
              CHOICE,
              "shrink-0 px-4 py-2 text-center",
              selected ? SELECTED : "hover:bg-accent",
            )}
          >
            <span className="block text-sm font-medium">{day.label}</span>
            {day.label !== day.detail && (
              <span
                className={cn(
                  "block text-xs",
                  selected
                    ? "text-primary-foreground/80"
                    : "text-muted-foreground",
                )}
              >
                {day.detail}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Step 3: free start times of the day, grouped morning / afternoon. */
export function SlotGrid(props: {
  groups: SlotGroup[];
  selected: Date | null;
  onSelect: (startsAt: Date) => void;
  isLoading: boolean;
  isError: boolean;
}) {
  if (props.isLoading)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Buscando horarios…
      </p>
    );
  if (props.isError)
    return (
      <p role="alert" className="text-sm text-destructive">
        No pudimos cargar los horarios. Probá de nuevo en un rato.
      </p>
    );
  if (props.groups.length === 0)
    return (
      <div className="rounded-xl border border-dashed px-4 py-6 text-center">
        <p className="font-medium">No quedan horarios este día</p>
        <p className="text-sm text-muted-foreground">
          Probá con otro día de la lista de arriba.
        </p>
      </div>
    );

  return (
    <div className="space-y-4">
      {props.groups.map((group) => (
        <div key={group.label} className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">
            {group.label}
          </p>
          <div className="grid grid-cols-4 gap-2">
            {group.slots.map((slot) => {
              const selected =
                props.selected?.getTime() === slot.startsAt.getTime();
              return (
                <button
                  key={slot.startsAt.toISOString()}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => props.onSelect(slot.startsAt)}
                  className={cn(
                    CHOICE,
                    "px-2 py-2 text-center text-sm font-medium",
                    selected ? SELECTED : "hover:bg-accent",
                  )}
                >
                  {slot.time}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
