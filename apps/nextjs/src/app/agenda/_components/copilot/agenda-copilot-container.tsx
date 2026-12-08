"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { useRefreshAgenda } from "../use-refresh-agenda";
import { AgendaCopilot } from "./agenda-copilot";

/** Owns the draft, the last exchange and both requests; only Confirmar writes. */
export function AgendaCopilotContainer() {
  const trpc = useTRPC();
  const refresh = useRefreshAgenda();
  // Held here because closing the sheet unmounts its content.
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [question, setQuestion] = useState<string>();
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
        // The open panel already says so, and a bottom toast covers its field.
        if (!open) toast.success("Turno cargado");
        if (booking.overlapWarning)
          toast.warning(
            "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
            { position: "top-center" },
          );
        ask.reset();
        setSavedClientName(clientName);
        await refresh();
      },
      onError: (error, sent) => {
        // The card shows the error, but a closed panel does not show the card.
        if (!open)
          toast.error("No se guardó el turno", {
            description: errorMessage(error),
          });
        if (error.data?.code === "UNPROCESSABLE_CONTENT")
          setHistorical(!sent.historical);
      },
    }),
  );

  const askCopilot = (asked: string) => {
    // The model keeps no memory between questions, so one that needs more
    // goes back to the field to be completed (never over newer typing).
    const returnToField = () => setPrompt((current) => current || asked);
    setQuestion(asked);
    setSavedClientName(undefined);
    setHistorical(undefined);
    create.reset();
    ask.mutate(
      { prompt: asked },
      {
        onSuccess: (answer) => {
          if (answer.kind === "clarify") returnToField();
        },
        onError: returnToField,
      },
    );
  };
  const confirmProposal = () => {
    if (result?.kind !== "proposal" || create.isPending) return;
    const { serviceId, startsAt, clientName, historical } = result.proposal;
    create.mutate({ serviceId, startsAt, clientName, historical });
  };
  const backToStart = () => {
    // A question given back untouched goes away with its answer; new typing stays.
    setPrompt((current) => (current === question ? "" : current));
    setQuestion(undefined);
    setSavedClientName(undefined);
    ask.reset();
    create.reset();
  };

  return (
    <AgendaCopilot
      open={open}
      onOpenChange={setOpen}
      prompt={prompt}
      onPromptChange={setPrompt}
      question={question}
      pending={ask.isPending}
      failed={ask.isError}
      savedClientName={savedClientName}
      result={result}
      onAsk={askCopilot}
      onBackToStart={backToStart}
      proposalActions={{
        pending: create.isPending,
        error: create.error ? errorMessage(create.error) : undefined,
        onConfirm: confirmProposal,
        onCancel: backToStart,
      }}
    />
  );
}
