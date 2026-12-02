import { cn } from "@acme/ui";

import type { DayBooking, DayException } from "./types";
import type { Span } from "~/lib/agenda-day";
import {
  computeWindow,
  dayBounds,
  formatRange,
  hourMarks,
  intersectsWindow,
  nowOffsetPx,
  PX_PER_MIN,
  slotTimes,
  spanLayout,
} from "~/lib/agenda-day";
import { KIND_LABEL } from "~/lib/schedule-exceptions";

const STRIPES =
  "repeating-linear-gradient(135deg, transparent 0 6px, hsl(var(--muted-foreground) / 0.12) 6px 7px)";

/**
 * Vertical timeline of one local day. Closed time is shaded, open ranges are
 * plain, and every step of the grid is a real button so the barber can tap an
 * empty spot (or use the keyboard). Bookings sit above the slots.
 */
export function DayTimeline(props: {
  date: string;
  timeZone: string;
  openRanges: Span[];
  exceptions: DayException[];
  bookings: DayBooking[];
  now: Date;
  stepMin: number;
  onSlotTap: (at: Date) => void;
  onBookingTap: (booking: DayBooking) => void;
}) {
  const { start, end } = dayBounds(props.date, props.timeZone);
  const window = computeWindow(props.openRanges, props.bookings, start, end);
  const height = (window.endMin - window.startMin) * PX_PER_MIN;
  const nowTop = nowOffsetPx(props.now, start, end, window);

  return (
    <div className="relative pl-12">
      {/* Hour labels live outside the clipped column. */}
      {hourMarks(props.date, props.timeZone, start, window).map((mark) => (
        <span
          key={mark.label}
          aria-hidden
          className="pointer-events-none absolute left-0 w-10 -translate-y-1/2 text-right text-xs text-muted-foreground"
          style={{ top: mark.top }}
        >
          {mark.label}
        </span>
      ))}
      <div
        className="relative overflow-hidden rounded-lg border"
        style={{ height, backgroundImage: STRIPES }}
      >
        {props.openRanges.map((range) => {
          const box = spanLayout(range, start, window);
          return (
            <div
              key={range.startsAt.toISOString()}
              data-testid="open-range"
              className="absolute inset-x-0 bg-background"
              style={{ top: box.top, height: box.height }}
            />
          );
        })}

        {hourMarks(props.date, props.timeZone, start, window).map((mark) => (
          <div
            key={mark.label}
            aria-hidden
            className="pointer-events-none absolute inset-x-0 border-t border-border"
            style={{ top: mark.top }}
          />
        ))}

        {props.exceptions
          .filter((e) => intersectsWindow(e, start, window))
          .map((exception) => {
            const box = spanLayout(exception, start, window);
            return (
              <div
                key={exception.id}
                className="pointer-events-none absolute inset-x-0 border-y border-dashed border-amber-500/60 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-800 dark:text-amber-300"
                style={{ top: box.top, height: box.height }}
              >
                {KIND_LABEL[exception.kind]}
                {exception.note ? ` · ${exception.note}` : ""}
              </div>
            );
          })}

        {slotTimes(start, window, props.stepMin, props.timeZone).map((slot) => (
          <button
            // By instant: the wall-clock label repeats on a DST fall-back day.
            key={slot.at.toISOString()}
            type="button"
            aria-label={`Agregar a las ${slot.label}`}
            onClick={() => props.onSlotTap(slot.at)}
            className="absolute inset-x-0 z-10 transition-colors focus-visible:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(hover:hover)]:hover:bg-primary/10"
            style={{ top: slot.top, height: slot.height }}
          />
        ))}

        {props.bookings.map((booking) => (
          <BookingCard
            key={booking.id}
            booking={booking}
            box={spanLayout(booking, start, window)}
            timeZone={props.timeZone}
            now={props.now}
            onTap={props.onBookingTap}
          />
        ))}

        {nowTop !== null && (
          <div
            data-testid="now-line"
            aria-hidden
            className="pointer-events-none absolute inset-x-0 z-30 border-t-2 border-red-500"
            style={{ top: nowTop }}
          >
            <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-red-500" />
          </div>
        )}
      </div>
    </div>
  );
}

function BookingCard(props: {
  booking: DayBooking;
  box: { top: number; height: number };
  timeZone: string;
  now: Date;
  onTap: (booking: DayBooking) => void;
}) {
  const { booking, box } = props;
  const isBlock = booking.kind === "block";
  const pendingDeposit = booking.status === "pending_deposit";
  // Started and still unmarked: the barber owes a "Vino / No vino".
  const unmarked =
    !isBlock && booking.status === "confirmed" && booking.startsAt <= props.now;
  const time = formatRange(booking.startsAt, booking.endsAt, props.timeZone);
  const title = isBlock
    ? `Bloqueado${booking.note ? ` · ${booking.note}` : ""}`
    : (booking.clientName ?? "Cliente");
  // Short items keep everything on one line.
  const compact = box.height < 48;

  return (
    <button
      type="button"
      onClick={() => props.onTap(booking)}
      className={cn(
        "absolute inset-x-1 z-20 overflow-hidden rounded-md px-2 text-left text-xs shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        compact ? "flex items-center gap-2" : "flex flex-col justify-center",
        isBlock
          ? "border border-dashed border-muted-foreground/50 bg-muted text-muted-foreground"
          : "bg-primary text-primary-foreground",
      )}
      style={{ top: box.top, height: box.height }}
    >
      <span className="shrink-0 font-semibold">{time}</span>
      <span className="truncate font-medium">{title}</span>
      {!isBlock && booking.service && !pendingDeposit && (
        <span className="truncate opacity-90">
          {compact && "· "}
          {booking.service.name}
        </span>
      )}
      {pendingDeposit && (
        <span className={compact ? "shrink-0" : "truncate"}>
          Seña pendiente
          {!compact && booking.service ? ` · ${booking.service.name}` : ""}
        </span>
      )}
      {unmarked && (
        <span
          role="img"
          aria-label="Falta marcar asistencia"
          className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-amber-400 ring-2 ring-primary"
        />
      )}
    </button>
  );
}
