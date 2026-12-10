"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import { useTRPC } from "~/trpc/react";
import { ReminderList } from "./reminder-list";

/** Tomorrow's WhatsApp reminders; a sent one leaves the list. */
export function ReminderSummary() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // The hourly run may remind a listed client meanwhile: keep the list fresh
  // so the barber does not send a second reminder by hand.
  const list = useQuery({
    ...trpc.booking.reminderList.queryOptions(),
    refetchInterval: 60_000,
  });
  const mark = useMutation(
    trpc.booking.markReminderSent.mutationOptions({
      // WhatsApp already opened: say it so the item left in the list is clear.
      onError: () =>
        toast.error("No pudimos registrar el recordatorio. Probá de nuevo."),
      onSuccess: (result) => {
        // The list was stale: the push or the WhatsApp API got there first.
        if (
          result.reminderChannel &&
          result.reminderChannel !== "whatsapp_manual"
        )
          toast.info(
            "Este turno ya tiene un recordatorio automático en curso.",
          );
        return Promise.all([
          queryClient.invalidateQueries({
            queryKey: trpc.booking.reminderList.queryKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: trpc.booking.day.queryKey(),
          }),
        ]);
      },
    }),
  );
  // Secondary info: no skeleton or error banner over the agenda.
  if (!list.data) return null;
  return (
    <ReminderList
      reminders={list.data.reminders}
      timeZone={list.data.timezone}
      now={new Date()}
      onRemind={(id) => mark.mutate({ id })}
    />
  );
}
