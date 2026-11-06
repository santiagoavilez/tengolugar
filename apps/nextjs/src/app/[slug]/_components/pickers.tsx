import { cn } from "@acme/ui";

import type { BookingDay, SlotGroup } from "~/lib/public-booking-days";
import { formatDuration, formatPrice } from "~/lib/service-format";

const FOCUS =
  "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export interface ServiceChoice {
  id: string;
  name: string;
  durationMin: number;
  price: number;
}

/** Step 1: radio cards with name, duration and price (ARS). */
export function ServicePicker(props: {
  services: ServiceChoice[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Servicio" className="grid gap-2.5">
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
              FOCUS,
              "flex min-h-16 items-center gap-3 rounded-2xl px-4 py-3 text-left",
              selected
                ? "border-2 border-foreground"
                : "border border-border hover:bg-secondary",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-[1.375rem] shrink-0 rounded-full",
                selected
                  ? "border-[7px] border-primary"
                  : "border-2 border-input",
              )}
            />
            <span className="flex-1">
              <span
                className={cn(
                  "block",
                  selected ? "font-bold" : "font-semibold",
                )}
              >
                {service.name}
              </span>
              <span className="block text-sm text-muted-foreground">
                {formatDuration(service.durationMin)}
              </span>
            </span>
            <span className={selected ? "font-bold" : "font-semibold"}>
              {formatPrice(service.price)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Step 2: the next days as horizontal tiles. */
export function DayPicker(props: {
  days: BookingDay[];
  selected: string;
  onSelect: (date: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Día"
      className="-mx-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]"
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
              FOCUS,
              "min-h-[4.75rem] min-w-[4rem] shrink-0 snap-start rounded-2xl px-3 py-2 text-center",
              selected
                ? "bg-foreground text-background"
                : "border border-border hover:bg-secondary",
            )}
          >
            <span className="block text-sm font-bold">{day.label}</span>
            {day.label !== day.detail && (
              <span
                className={cn(
                  "block text-xs font-medium",
                  selected ? "text-background/80" : "text-muted-foreground",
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
      <div role="status" className="grid grid-cols-3 gap-2">
        <span className="sr-only">Buscando horarios…</span>
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            aria-hidden
            className="h-[3.25rem] animate-pulse rounded-full bg-secondary"
          />
        ))}
      </div>
    );
  if (props.isError)
    return (
      <p role="alert" className="text-sm text-destructive">
        No pudimos cargar los horarios. Probá de nuevo en un rato.
      </p>
    );
  if (props.groups.length === 0)
    return (
      <div className="rounded-2xl bg-secondary px-4 py-6 text-center">
        <p className="font-semibold">No quedan horarios este día</p>
        <p className="text-sm text-muted-foreground">
          Probá con otro día de la lista de arriba.
        </p>
      </div>
    );

  return (
    <div className="space-y-5">
      {props.groups.map((group) => (
        <div key={group.label} className="space-y-2.5">
          <p className="text-[0.9375rem] font-bold">{group.label}</p>
          <div className="grid grid-cols-3 gap-2">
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
                    FOCUS,
                    "h-[3.25rem] rounded-full text-base tabular-nums",
                    selected
                      ? "bg-primary font-bold text-primary-foreground"
                      : "border border-border font-semibold hover:bg-secondary",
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
