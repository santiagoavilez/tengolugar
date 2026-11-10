"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@acme/ui/button";
import { Skeleton } from "@acme/ui/skeleton";
import { toast } from "@acme/ui/toast";

import type { AppointmentValue, BlockValue } from "./create-dialog";
import { parseDateParam } from "~/lib/agenda-day";
import { addDays, todayIn } from "~/lib/schedule-exceptions";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { BookingDialog } from "./booking-dialog";
import { CreateDialog } from "./create-dialog";
import { DayHeader } from "./day-header";
import { DayTimeline } from "./day-timeline";

const TICK_MS = 60_000;

/** The day agenda: queries `booking.day` for the date in `?fecha=` and owns the dialogs. */
export function DayAgendaContainer(props: {
  timeZone: string;
  slotStepMin: number;
}) {
  const { timeZone } = props;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Re-read the clock once a minute so the "now" line and "today" stay right.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const today = todayIn(now, timeZone);
  const date = parseDateParam(searchParams.get("fecha"), today);
  const goTo = (target: string) =>
    router.push(target === today ? pathname : `${pathname}?fecha=${target}`);

  const day = useQuery(trpc.booking.day.queryOptions({ date }));
  // Already loaded by the agenda page: the name the WhatsApp reminder signs.
  const me = useQuery(trpc.account.me.queryOptions());
  const services = useQuery(trpc.service.list.queryOptions());
  const weekly = useQuery(trpc.schedule.getWeekly.queryOptions());

  const [creatingAt, setCreatingAt] = useState<Date | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.booking.day.queryKey() });

  const createAppointment = useMutation(
    trpc.booking.createAppointment.mutationOptions({
      onSuccess: async () => {
        setCreatingAt(null);
        toast.success("Turno cargado");
        await refresh();
      },
    }),
  );
  const createBlock = useMutation(
    trpc.booking.createBlock.mutationOptions({
      onSuccess: async () => {
        setCreatingAt(null);
        toast.success("Horario bloqueado");
        await refresh();
      },
    }),
  );
  const markAttendance = useMutation(
    trpc.booking.markAttendance.mutationOptions({
      onSuccess: async () => {
        toast.success("Asistencia guardada");
        await Promise.all([
          refresh(),
          queryClient.invalidateQueries({
            queryKey: trpc.booking.attendanceStats.queryKey(),
          }),
        ]);
      },
    }),
  );
  const markReminderSent = useMutation(
    trpc.booking.markReminderSent.mutationOptions({
      onError: () =>
        toast.error("No pudimos registrar el recordatorio. Probá de nuevo."),
      onSuccess: () =>
        Promise.all([
          refresh(),
          queryClient.invalidateQueries({
            queryKey: trpc.booking.reminderList.queryKey(),
          }),
        ]),
    }),
  );
  const cancel = useMutation(
    trpc.booking.cancel.mutationOptions({
      onSuccess: async () => {
        setSelectedId(null);
        toast.success("Listo, el horario quedó libre");
        await refresh();
      },
    }),
  );

  // A pending request is left alone: resetting it drops its pending state
  // and lets the other tab send a second request meanwhile.
  const clearCreateError = () => {
    if (!createAppointment.isPending) createAppointment.reset();
    if (!createBlock.isPending) createBlock.reset();
  };
  const openCreate = (at: Date) => {
    clearCreateError();
    setCreatingAt(at);
  };
  const openBooking = (id: string) => {
    cancel.reset();
    markAttendance.reset();
    setSelectedId(id);
  };

  const submitAppointment = (value: AppointmentValue) =>
    createAppointment.mutate(value);
  const submitBlock = (value: BlockValue) => createBlock.mutate(value);

  const activeServices = (services.data ?? []).filter((s) => s.isActive);
  const selected = day.data?.bookings.find((b) => b.id === selectedId) ?? null;
  const hasNoSchedule = weekly.isSuccess && weekly.data.length === 0;
  const createFailure = createAppointment.error ?? createBlock.error;
  const createError = createFailure ? errorMessage(createFailure) : undefined;
  const closedDay = day.data?.openRanges.length === 0 && !hasNoSchedule;

  return (
    <div className="space-y-4">
      <DayHeader
        date={date}
        today={today}
        onPrevious={() => goTo(addDays(date, -1))}
        onNext={() => goTo(addDays(date, 1))}
        onToday={() => goTo(today)}
      />

      {hasNoSchedule && (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            Todavía no cargaste tus horarios de atención. Con ellos vas a ver
            cuándo estás disponible.
          </p>
          <Button asChild size="sm">
            <Link href="/agenda/horarios">Cargar horarios</Link>
          </Button>
        </div>
      )}
      {closedDay && (
        <p className="text-center text-sm text-muted-foreground">
          Este día no atendés
        </p>
      )}

      {day.isPending ? (
        <Skeleton className="ml-12 h-96" />
      ) : day.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu agenda. Probá de nuevo en un rato.
        </p>
      ) : (
        <DayTimeline
          date={date}
          timeZone={timeZone}
          openRanges={day.data.openRanges}
          exceptions={day.data.exceptions}
          bookings={day.data.bookings}
          now={now}
          stepMin={props.slotStepMin}
          onSlotTap={openCreate}
          onBookingTap={(booking) => openBooking(booking.id)}
        />
      )}

      <CreateDialog
        open={!!creatingAt}
        onOpenChange={(open) => !open && setCreatingAt(null)}
        start={creatingAt}
        date={date}
        timeZone={timeZone}
        stepMin={props.slotStepMin}
        services={activeServices}
        openRanges={day.data?.openRanges ?? []}
        isPending={createAppointment.isPending || createBlock.isPending}
        error={createError}
        onSubmitAppointment={submitAppointment}
        onSubmitBlock={submitBlock}
        onClearError={clearCreateError}
      />
      <BookingDialog
        booking={selected}
        timeZone={timeZone}
        now={now}
        professionalName={me.data?.professional.name ?? ""}
        isPending={cancel.isPending}
        isMarking={markAttendance.isPending}
        error={
          cancel.error
            ? errorMessage(cancel.error)
            : markAttendance.error
              ? errorMessage(markAttendance.error)
              : undefined
        }
        onCancelBooking={(id) => cancel.mutate({ id })}
        onMarkAttendance={(id, status) => markAttendance.mutate({ id, status })}
        onRemind={(id) => markReminderSent.mutate({ id })}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
