import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

import { dayLabel, weekdayHeader, weekTitle } from "~/lib/public-booking-days";
import { timeOf } from "~/lib/schedule-exceptions";

const FOCUS =
  "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export interface WeekDay {
  date: string;
  status: "open" | "full" | "closed" | "unavailable";
  slots: { startsAt: Date; endsAt: Date }[];
}

/**
 * A whole week of free times, one column per day (Monday to Sunday), so a
 * client finds a free time without opening each full day. Times are in the
 * account zone.
 */
export function WeekGrid(props: {
  weekStart: string;
  days: WeekDay[];
  today: string;
  timeZone: string;
  selected: Date | null;
  onSelect: (startsAt: Date) => void;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  isLoading: boolean;
  isError: boolean;
}) {
  const noneFree =
    props.days.length > 0 && props.days.every((d) => d.slots.length === 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-full"
          aria-label="Semana anterior"
          disabled={!props.canPrev}
          onClick={props.onPrev}
        >
          <ChevronLeftIcon />
        </Button>
        <p className="text-center text-[0.9375rem] font-bold">
          {weekTitle(props.weekStart)}
        </p>
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-full"
          aria-label="Semana siguiente"
          disabled={!props.canNext}
          onClick={props.onNext}
        >
          <ChevronRightIcon />
        </Button>
      </div>

      {props.isError ? (
        <p role="alert" className="text-sm text-destructive">
          No pudimos cargar los horarios. Probá de nuevo en un rato.
        </p>
      ) : props.isLoading ? (
        <div role="status" className="grid grid-cols-7 gap-1">
          <span className="sr-only">Buscando horarios…</span>
          {Array.from({ length: 21 }, (_, i) => (
            <span
              key={i}
              aria-hidden
              className="h-11 animate-pulse rounded-lg bg-secondary"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Seven columns fit a 360 px phone; narrower screens scroll only the grid. */}
          <div className="-mx-1 overflow-x-auto px-1">
            <ul className="grid min-w-[19.5rem] grid-cols-7 gap-1">
              {props.days.map((day) => {
                const header = weekdayHeader(day.date);
                const name = `${header.weekday} ${header.day}`;
                return (
                  <li key={day.date} aria-label={name} className="space-y-1">
                    <p
                      aria-hidden
                      className={cn(
                        "pb-1 text-center text-xs leading-tight",
                        day.status === "unavailable"
                          ? "text-muted-foreground/60"
                          : "font-semibold",
                      )}
                    >
                      {header.weekday}
                      <span className="block text-sm font-bold">
                        {header.day}
                      </span>
                    </p>
                    {day.status === "closed" && (
                      <p className="rounded-lg bg-secondary px-0.5 py-2 text-center text-[0.6875rem] leading-tight text-muted-foreground">
                        No atiende
                      </p>
                    )}
                    {day.status === "full" && (
                      <p className="rounded-lg bg-secondary px-0.5 py-2 text-center text-[0.6875rem] leading-tight text-muted-foreground">
                        Sin turnos
                      </p>
                    )}
                    {day.slots.map((slot) => {
                      const time = timeOf(slot.startsAt, props.timeZone);
                      const selected =
                        props.selected?.getTime() === slot.startsAt.getTime();
                      return (
                        <button
                          key={slot.startsAt.toISOString()}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`${dayLabel(props.today, day.date)} ${time}`}
                          onClick={() => props.onSelect(slot.startsAt)}
                          className={cn(
                            FOCUS,
                            "h-11 w-full rounded-lg text-[0.8125rem] tabular-nums",
                            selected
                              ? "bg-primary font-bold text-primary-foreground"
                              : "border border-border font-semibold hover:bg-secondary",
                          )}
                        >
                          {time}
                        </button>
                      );
                    })}
                  </li>
                );
              })}
            </ul>
          </div>
          {noneFree && (
            <p className="rounded-2xl bg-secondary px-4 py-4 text-center text-sm font-semibold">
              No quedan turnos esta semana.
              {props.canNext && " Probá la semana siguiente."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
