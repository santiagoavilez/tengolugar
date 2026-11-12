import type { WeeklyRow } from "~/lib/schedule-week";
import { weekHours } from "~/lib/public-page";

/** "Horarios": Monday to Sunday, closed days included. */
export function HoursSection(props: { hours: readonly WeeklyRow[] }) {
  return (
    <section aria-labelledby="hours-title" className="space-y-2">
      <h2 id="hours-title" className="text-lg font-bold">
        Horarios
      </h2>
      <dl className="divide-y text-sm">
        {weekHours(props.hours).map((row) => (
          <div key={row.day} className="flex justify-between gap-4 py-2">
            <dt>{row.day}</dt>
            <dd
              className={
                row.hours === "Cerrado" ? "text-muted-foreground" : undefined
              }
            >
              {row.hours}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
