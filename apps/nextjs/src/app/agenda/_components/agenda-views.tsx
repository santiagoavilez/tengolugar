"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { cn } from "@acme/ui";

import { parseDateParam } from "~/lib/agenda-day";
import { todayIn } from "~/lib/schedule-exceptions";
import { DayAgendaContainer } from "./day/day-agenda-container";
import { MonthSummary } from "./month-summary";
import { WeekAgendaContainer } from "./week/week-agenda-container";

/** "Día | Semana" switch of the agenda; `?vista=semana` picks the week, `?fecha=` is kept. */
export function AgendaViews(props: { timeZone: string; slotStepMin: number }) {
  const searchParams = useSearchParams();
  const isWeek = searchParams.get("vista") === "semana";
  const fecha = searchParams.get("fecha");
  const views = [
    {
      id: "dia",
      label: "Día",
      href: fecha ? `/agenda?fecha=${fecha}` : "/agenda",
      active: !isWeek,
    },
    {
      id: "semana",
      label: "Semana",
      href: `/agenda?vista=semana${fecha ? `&fecha=${fecha}` : ""}`,
      active: isWeek,
    },
  ];

  // The month of the day or week on screen.
  const date = parseDateParam(fecha, todayIn(new Date(), props.timeZone));

  return (
    <div className="space-y-4">
      <MonthSummary date={date} />
      <nav
        aria-label="Vista de la agenda"
        className="grid grid-cols-2 rounded-xl bg-secondary p-1"
      >
        {views.map((view) => (
          <Link
            key={view.id}
            href={view.href}
            aria-current={view.active ? "page" : undefined}
            className={cn(
              "rounded-lg py-2 text-center text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              view.active
                ? "bg-background shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {view.label}
          </Link>
        ))}
      </nav>
      {isWeek ? (
        <WeekAgendaContainer {...props} />
      ) : (
        <DayAgendaContainer {...props} />
      )}
    </div>
  );
}
