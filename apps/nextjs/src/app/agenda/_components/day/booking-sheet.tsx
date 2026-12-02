"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import type { DayBooking } from "./types";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { appOrigin } from "../public-config";
import { useRefreshAgenda } from "../use-refresh-agenda";
import { BookingDialog } from "./booking-dialog";

/**
 * The booking details sheet with its actions (cancel, attendance, WhatsApp
 * reminder), shared by the day and the week views.
 */
export function BookingSheet(props: {
  booking: DayBooking | null;
  timeZone: string;
  now: Date;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // Keep the target while the agenda drops the cancelled row on refetch.
  const [cancelTarget, setCancelTarget] = useState<DayBooking | null>(null);
  const me = useQuery(trpc.account.me.queryOptions());
  const slug = me.data?.professional.slug;

  const refresh = useRefreshAgenda();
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
        toast.success("Listo, el horario quedó libre");
        await refresh();
      },
    }),
  );

  return (
    <BookingDialog
      booking={cancelTarget ?? props.booking}
      timeZone={props.timeZone}
      now={props.now}
      professionalName={me.data?.professional.name ?? ""}
      bookingLink={
        slug
          ? new URL(`/${encodeURIComponent(slug)}`, appOrigin).href
          : undefined
      }
      cancellation={
        cancelTarget && cancel.data
          ? {
              noticeSent: cancel.data.noticeSent,
              reason: cancel.data.reason ?? undefined,
            }
          : undefined
      }
      isPending={cancel.isPending}
      isMarking={markAttendance.isPending}
      error={
        cancel.error
          ? errorMessage(cancel.error)
          : markAttendance.error
            ? errorMessage(markAttendance.error)
            : undefined
      }
      onCancelBooking={(id, reason) => {
        if (props.booking?.kind === "appointment") {
          setCancelTarget(props.booking);
          cancel.mutate({ id, reason });
        } else {
          cancel.mutate({ id }, { onSuccess: props.onClose });
        }
      }}
      onMarkAttendance={(id, status) => markAttendance.mutate({ id, status })}
      onRemind={(id) => markReminderSent.mutate({ id })}
      onClose={() => {
        // A new booking opens without the last one's error.
        setCancelTarget(null);
        cancel.reset();
        markAttendance.reset();
        props.onClose();
      }}
    />
  );
}
