"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@acme/ui/button";
import { Skeleton } from "@acme/ui/skeleton";
import { toast } from "@acme/ui/toast";

import type { AppointmentValue, BlockValue } from "../day/create-dialog";
import type { WeekDayView } from "./week-grid";
import type { DayWindow, Span } from "~/lib/agenda-day";
import { computeWindow, dayBounds, parseDateParam } from "~/lib/agenda-day";
import {
  freeGaps,
  gapStartAt,
  MS_PER_MIN,
  nextStepAt,
  occupancyPct,
  weekDays,
  weekTitle,
} from "~/lib/agenda-week";
import { addDays, todayIn } from "~/lib/schedule-exceptions";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { BookingSheet } from "../day/booking-sheet";
import { CreateDialog } from "../day/create-dialog";
import { IncomeSummary } from "../income-summary";
import { useRefreshAgenda } from "../use-refresh-agenda";
import { WeekGrid } from "./week-grid";

// Re-read the clock once a minute.
const TICK_MS = MS_PER_MIN;

/**
 * The week agenda (`?vista=semana`): the seven `booking.day` queries of the
 * week that holds `?fecha=` (one batched request, same cache as the day view),
 * drawn as an occupancy map. Tapping a free gap opens the day view's
 * "Agregar a tu agenda" sheet at that time; tapping a booking or a block opens
 * its details sheet, as in the day view.
 */
export function WeekAgendaContainer(props: {
  timeZone: string;
  slotStepMin: number;
}) {
  const { timeZone, slotStepMin } = props;
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Re-read the clock once a minute so past time stops counting as free.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const today = todayIn(now, timeZone);
  const date = parseDateParam(searchParams.get("fecha"), today);
  const days = weekDays(date);
  const goTo = (target: string) =>
    router.push(`${pathname}?vista=semana&fecha=${target}`);

  const week = useQueries({
    queries: days.map((day) => trpc.booking.day.queryOptions({ date: day })),
  });
  const services = useQuery(trpc.service.list.queryOptions());

  const [creating, setCreating] = useState<{ day: string; at: Date } | null>(
    null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const refresh = useRefreshAgenda();
  const createAppointment = useMutation(
    trpc.booking.createAppointment.mutationOptions({
      onSuccess: async (booking) => {
        setCreating(null);
        toast.success("Turno cargado");
        if (booking.overlapWarning)
          toast.warning(
            "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
          );
        await refresh();
      },
    }),
  );
  const createBlock = useMutation(
    trpc.booking.createBlock.mutationOptions({
      onSuccess: async () => {
        setCreating(null);
        toast.success("Horario bloqueado");
        await refresh();
      },
    }),
  );
  // Same rule as the day view: a pending request keeps its state.
  const clearCreateError = () => {
    if (!createAppointment.isPending) createAppointment.reset();
    if (!createBlock.isPending) createBlock.reset();
  };

  const activeServices = (services.data ?? []).filter((s) => s.isActive);
  // A gap shorter than every service cannot be offered; without services, one step.
  const minGap = activeServices.length
    ? Math.min(...activeServices.map((s) => s.durationMin))
    : slotStepMin;

  const header = (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Semana anterior"
        onClick={() => goTo(addDays(days[0] ?? date, -7))}
      >
        <ChevronLeftIcon />
      </Button>
      <h2
        aria-live="polite"
        className="flex-1 text-center text-base font-semibold"
      >
        {weekTitle(days)}
      </h2>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Semana siguiente"
        onClick={() => goTo(addDays(days[0] ?? date, 7))}
      >
        <ChevronRightIcon />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={days.includes(today)}
        onClick={() => goTo(today)}
      >
        Hoy
      </Button>
    </div>
  );

  // Only a day that never loaded is an error: a failed background refresh
  // keeps the data already on screen.
  if (week.some((q) => q.isError && !q.data))
    return (
      <div className="space-y-4">
        {header}
        <p role="alert" className="text-destructive">
          No pudimos cargar tu agenda. Probá de nuevo en un rato.
        </p>
      </div>
    );

  const loaded = week.flatMap((q) => (q.data ? [q.data] : []));
  if (loaded.length < days.length)
    return (
      <div className="space-y-4">
        {header}
        <Skeleton className="h-96" />
      </div>
    );

  const views: WeekDayView[] = loaded.map((data, i) => {
    const day = days[i] ?? data.date;
    const { start } = dayBounds(day, timeZone);
    const open: Span[] = data.openRanges;
    const busy = data.bookings.map((b) => ({
      id: b.id,
      kind: b.kind,
      clientName: b.clientName,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
    }));
    return {
      date: day,
      dayStart: start,
      openRanges: open,
      busy,
      // Free time starts at the next step from now, never in the past.
      gaps: freeGaps(open, busy, nextStepAt(now, start, slotStepMin), minGap),
      pct: occupancyPct(open, busy),
    };
  });
  const windows = views.map((v) =>
    computeWindow(
      v.openRanges,
      v.busy,
      v.dayStart,
      dayBounds(v.date, timeZone).end,
    ),
  );
  // One shared axis: from the earliest opening of the week to the latest close.
  const axis: DayWindow = {
    startMin: Math.min(...windows.map((w) => w.startMin)),
    endMin: Math.max(...windows.map((w) => w.endMin)),
  };

  const income = loaded.reduce(
    (sum, d) => ({
      clients: sum.clients + d.summary.clients,
      expected: sum.expected + d.summary.expected,
      collected: sum.collected + d.summary.collected,
    }),
    { clients: 0, expected: 0, collected: 0 },
  );

  const creatingDay = creating ? loaded[days.indexOf(creating.day)] : undefined;
  const selected =
    loaded.flatMap((d) => d.bookings).find((b) => b.id === selectedId) ?? null;
  const createFailure = createAppointment.error ?? createBlock.error;

  return (
    <div className="space-y-4">
      {header}
      {income.clients > 0 && (
        <IncomeSummary label="Resumen de la semana" summary={income} />
      )}
      <WeekGrid
        days={views}
        today={today}
        timeZone={timeZone}
        window={axis}
        onGapTap={(day, gap, tappedMin) => {
          clearCreateError();
          setCreating({
            day: day.date,
            at: gapStartAt(gap, day.dayStart, tappedMin, slotStepMin),
          });
        }}
        onBookingTap={setSelectedId}
      />
      <CreateDialog
        open={!!creating}
        onOpenChange={(open) => !open && setCreating(null)}
        start={creating?.at ?? null}
        date={creating?.day ?? date}
        timeZone={timeZone}
        stepMin={slotStepMin}
        services={activeServices}
        openRanges={creatingDay?.openRanges ?? []}
        isPending={createAppointment.isPending || createBlock.isPending}
        error={createFailure ? errorMessage(createFailure) : undefined}
        onSubmitAppointment={(value: AppointmentValue) =>
          createAppointment.mutate(value)
        }
        onSubmitBlock={(value: BlockValue) => createBlock.mutate(value)}
        onClearError={clearCreateError}
      />
      <BookingSheet
        booking={selected}
        timeZone={timeZone}
        now={now}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
