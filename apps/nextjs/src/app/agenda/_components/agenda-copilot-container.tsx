"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { AgendaCopilot } from "./agenda-copilot";
import { useRefreshAgenda } from "./use-refresh-agenda";

export function AgendaCopilotContainer() {
  const trpc = useTRPC();
  const refresh = useRefreshAgenda();
  const [savedClientName, setSavedClientName] = useState<string>();
  const ask = useMutation(trpc.booking.askSchedule.mutationOptions());
  const create = useMutation(
    trpc.booking.createAppointment.mutationOptions({
      onSuccess: async (booking, { clientName }) => {
        toast.success("Turno cargado");
        if (booking.overlapWarning)
          toast.warning(
            "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
          );
        ask.reset();
        setSavedClientName(clientName);
        await refresh();
      },
    }),
  );

  return (
    <AgendaCopilot
      pending={ask.isPending}
      failed={ask.isError}
      savedClientName={savedClientName}
      result={ask.data}
      onAsk={(prompt) => {
        setSavedClientName(undefined);
        create.reset();
        ask.mutate({ prompt });
      }}
      proposalActions={{
        pending: create.isPending,
        error: create.error ? errorMessage(create.error) : undefined,
        onConfirm: () => {
          if (ask.data?.kind !== "proposal" || create.isPending) return;
          const { serviceId, startsAt, clientName } = ask.data.proposal;
          create.mutate({ serviceId, startsAt, clientName });
        },
        onCancel: () => {
          ask.reset();
          create.reset();
        },
      }}
    />
  );
}
