"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import type { DayBooking } from "./types";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { BookingDialog } from "./booking-dialog";

/**
 * The booking details sheet with its actions (cancel, attendance, WhatsApp
 * reminder), shared by the day and the week views. Closes itself on cancel.
 */
export function BookingSheet(props: {
  booking: DayBooking | null;
  timeZone: string;
  now: Date;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // Already loaded by the agenda page: the name the WhatsApp reminder signs.
  const me = useQuery(trpc.account.me.queryOptions());

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.booking.day.queryKey() });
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
      // WhatsApp already opened: say it so the state left on screen is clear.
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
        props.onClose();
        toast.success("Listo, el horario quedó libre");
        await refresh();
      },
    }),
  );

  return (
    <BookingDialog
      booking={props.booking}
      timeZone={props.timeZone}
      now={props.now}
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
      onClose={() => {
        // A new booking opens without the last one's error.
        cancel.reset();
        markAttendance.reset();
        props.onClose();
      }}
    />
  );
}
