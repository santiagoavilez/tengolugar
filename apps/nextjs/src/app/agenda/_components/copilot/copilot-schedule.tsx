import type { RouterOutputs } from "@acme/api";

import { formatDayTitle } from "~/lib/agenda-day";
import { timeOf, todayIn } from "~/lib/schedule-exceptions";

type Schedule = Extract<
  RouterOutputs["booking"]["askSchedule"],
  { kind: "schedule" }
>;

const bookingLabel = (kind: string, serviceName: string | null) => {
  if (kind === "block") return "Bloqueo";
  const name = serviceName?.trim();
  if (name) return name;
  return "Turno";
};

/** The appointments and blocks of the day the professional asked for. */
export function CopilotSchedule({ schedule }: { schedule: Schedule }) {
  const { date, timezone, bookings } = schedule;

  return (
    <>
      <p className="font-medium">
        {formatDayTitle(date, todayIn(new Date(), timezone))}
      </p>
      {bookings.length === 0 ? (
        <p>No hay turnos ni bloqueos para esa fecha.</p>
      ) : (
        <ul className="divide-y">
          {bookings.map((booking, index) => (
            <li
              key={`${booking.startsAt.toISOString()}-${index}`}
              className="flex gap-4 py-2.5"
            >
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {timeOf(booking.startsAt, timezone)}–
                {timeOf(booking.endsAt, timezone)}
              </span>{" "}
              <span className="min-w-0 break-words">
                {bookingLabel(booking.kind, booking.serviceName)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
