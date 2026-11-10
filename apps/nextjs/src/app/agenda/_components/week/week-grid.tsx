import Link from "next/link";

import { cn } from "@acme/ui";

import type { DayWindow, Span } from "~/lib/agenda-day";
import { formatRange } from "~/lib/agenda-day";
import { MS_PER_MIN } from "~/lib/agenda-week";
import { longDate } from "~/lib/schedule-exceptions";

/** Smaller than the day view's scale so a whole week fits on a phone screen. */
export const WEEK_PX_PER_MIN = 0.75;
const MIN_BUSY_PX = 3;
// Indexed by getUTCDay(): Sunday first.
const INITIALS = ["D", "L", "M", "M", "J", "V", "S"];
const initialOf = (date: string) =>
  INITIALS[new Date(`${date}T12:00:00Z`).getUTCDay()];
const STRIPES =
  "repeating-linear-gradient(135deg, transparent 0 6px, hsl(var(--muted-foreground) / 0.12) 6px 7px)";

export interface WeekDayView {
  date: string;
  /** The local midnight the minute axis counts from. */
  dayStart: Date;
  openRanges: Span[];
  busy: (Span & {
    id: string;
    kind: "appointment" | "block";
    clientName: string | null;
  })[];
  /** Free time that can still be filled. */
  gaps: Span[];
  /** Busy share of the working hours; null when the barber does not work. */
  pct: number | null;
}

const minuteOf = (day: WeekDayView, instant: Date) =>
  (instant.getTime() - day.dayStart.getTime()) / MS_PER_MIN;

const box = (day: WeekDayView, span: Span, window: DayWindow) => {
  const from = Math.max(minuteOf(day, span.startsAt), window.startMin);
  const to = Math.min(minuteOf(day, span.endsAt), window.endMin);
  return {
    top: (from - window.startMin) * WEEK_PX_PER_MIN,
    height: Math.max(0, to - from) * WEEK_PX_PER_MIN,
  };
};

/**
 * The week as an occupancy map: one column per day, filled where there is a
 * booking or a block, empty where the barber is free, striped when closed. No
 * text in the cells (a column is ~45px on a phone); the day header links to
 * the day view and carries the occupancy. Tapping a free gap reports the
 * minute of the day that was tapped; tapping a booking or a block reports it.
 */
export function WeekGrid(props: {
  days: WeekDayView[];
  today: string;
  timeZone: string;
  window: DayWindow;
  onGapTap: (day: WeekDayView, gap: Span, tappedMin: number) => void;
  onBookingTap: (id: string) => void;
}) {
  const { window } = props;
  const height = (window.endMin - window.startMin) * WEEK_PX_PER_MIN;
  const hours: number[] = [];
  for (let m = Math.ceil(window.startMin / 60) * 60; m < window.endMin; m += 60)
    hours.push(m);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[2rem_repeat(7,minmax(0,1fr))] gap-x-1">
        <span />
        {props.days.map((day) => {
          const isToday = day.date === props.today;
          const label = `${longDate(day.date)}${
            day.pct === null ? ", no atendés" : `, ${day.pct}% ocupado`
          }`;
          return (
            <Link
              key={day.date}
              href={`/agenda?fecha=${day.date}`}
              aria-label={label}
              className={cn(
                "flex flex-col items-center rounded-md py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isToday ? "font-bold text-primary" : "text-muted-foreground",
              )}
            >
              <span aria-hidden>{initialOf(day.date)}</span>
              <span aria-hidden className="text-base font-semibold">
                {Number(day.date.slice(8))}
              </span>
              <span
                aria-hidden
                data-testid="day-occupancy"
                className="text-[0.7rem] font-semibold"
              >
                {day.pct === null ? "—" : `${day.pct}%`}
              </span>
            </Link>
          );
        })}

        <div className="relative" style={{ height }} aria-hidden>
          {hours.map((m) => (
            <span
              key={m}
              className="absolute right-1 -translate-y-1/2 text-[0.65rem] text-muted-foreground"
              style={{ top: (m - window.startMin) * WEEK_PX_PER_MIN }}
            >
              {m / 60}
            </span>
          ))}
        </div>

        {props.days.map((day) => (
          <div
            key={day.date}
            data-testid={`week-day-${day.date}`}
            className="relative overflow-hidden rounded-md border"
            style={{ height, backgroundImage: STRIPES }}
          >
            {day.openRanges.map((range) => (
              <div
                key={range.startsAt.toISOString()}
                aria-hidden
                className="absolute inset-x-0 bg-background"
                style={box(day, range, window)}
              />
            ))}
            {hours.map((m) => (
              <div
                key={m}
                aria-hidden
                className="pointer-events-none absolute inset-x-0 border-t border-border/60"
                style={{ top: (m - window.startMin) * WEEK_PX_PER_MIN }}
              />
            ))}
            {day.busy.map((item) => {
              const b = box(day, item, window);
              const range = formatRange(
                item.startsAt,
                item.endsAt,
                props.timeZone,
              );
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`busy-${item.kind}`}
                  aria-label={
                    item.kind === "block"
                      ? `Bloqueado el ${longDate(day.date)}, ${range}`
                      : `Turno de ${item.clientName ?? "un cliente"} el ${longDate(day.date)}, ${range}`
                  }
                  onClick={() => props.onBookingTap(item.id)}
                  className={cn(
                    "absolute inset-x-0.5 z-10 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                    item.kind === "block"
                      ? "bg-muted-foreground/40"
                      : "bg-primary",
                  )}
                  style={{
                    top: b.top,
                    height: Math.max(b.height, MIN_BUSY_PX),
                  }}
                />
              );
            })}
            {day.gaps.map((gap) => (
              <button
                key={gap.startsAt.toISOString()}
                type="button"
                aria-label={`Libre el ${longDate(day.date)}, ${formatRange(
                  gap.startsAt,
                  gap.endsAt,
                  props.timeZone,
                )}`}
                onClick={(e) => {
                  // Gaps are placed from the column's padding box: skip its border.
                  const column = e.currentTarget.parentElement;
                  const top = column
                    ? column.getBoundingClientRect().top + column.clientTop
                    : 0;
                  // A keyboard click has no pointer position: it lands on the gap's start.
                  const offset = e.clientY ? e.clientY - top : 0;
                  props.onGapTap(
                    day,
                    gap,
                    window.startMin + offset / WEEK_PX_PER_MIN,
                  );
                }}
                className="absolute inset-x-0 z-10 transition-colors focus-visible:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(hover:hover)]:hover:bg-primary/10"
                style={box(day, gap, window)}
              />
            ))}
          </div>
        ))}
      </div>

      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Legend className="bg-primary" label="Turno" />
        <Legend className="bg-muted-foreground/40" label="Bloqueado" />
        <Legend className="border bg-background" label="Libre" />
        <Legend
          className="border"
          style={{ backgroundImage: STRIPES }}
          label="No atendés"
        />
      </ul>
    </div>
  );
}

function Legend(props: {
  className: string;
  style?: React.CSSProperties;
  label: string;
}) {
  return (
    <li className="flex items-center gap-1.5">
      <span
        aria-hidden
        className={cn("size-3 rounded-sm", props.className)}
        style={props.style}
      />
      {props.label}
    </li>
  );
}
