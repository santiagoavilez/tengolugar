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
  // Set when the server says the visit ended (or not) since the card was built.
  const [historical, setHistorical] = useState<boolean>();
  const ask = useMutation(trpc.booking.askSchedule.mutationOptions());
  const result =
    ask.data?.kind === "proposal" && historical !== undefined
      ? { ...ask.data, proposal: { ...ask.data.proposal, historical } }
      : ask.data;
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
      onError: (error, sent) => {
        if (error.data?.code === "UNPROCESSABLE_CONTENT")
          setHistorical(!sent.historical);
      },
    }),
  );

  return (
    <AgendaCopilot
      pending={ask.isPending}
      failed={ask.isError}
      savedClientName={savedClientName}
      result={result}
      onAsk={(prompt) => {
        setSavedClientName(undefined);
        setHistorical(undefined);
        create.reset();
        ask.mutate({ prompt });
      }}
      proposalActions={{
        pending: create.isPending,
        error: create.error ? errorMessage(create.error) : undefined,
        onConfirm: () => {
          if (result?.kind !== "proposal" || create.isPending) return;
          const { serviceId, startsAt, clientName, historical } =
            result.proposal;
          create.mutate({ serviceId, startsAt, clientName, historical });
        },
        onCancel: () => {
          ask.reset();
          create.reset();
        },
      }}
    />
  );
}
