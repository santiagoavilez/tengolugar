"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import type { CopilotExchange } from "./agenda-copilot-answer";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { useRefreshAgenda } from "../use-refresh-agenda";
import { AgendaCopilot } from "./agenda-copilot";

/** Closes an unconfirmed card, so only the last exchange can be confirmed. */
const discardProposal = (exchanges: CopilotExchange[]): CopilotExchange[] =>
  exchanges.map((exchange) =>
    exchange.answer?.kind === "proposal"
      ? { ...exchange, answer: { ...exchange.answer, kind: "discarded" } }
      : exchange,
  );

/** Owns the draft, the conversation and both requests; only Confirmar writes. */
export function AgendaCopilotContainer() {
  const trpc = useTRPC();
  const refresh = useRefreshAgenda();
  // Held here because closing the sheet unmounts its content.
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [exchanges, setExchanges] = useState<CopilotExchange[]>([]);
  const last = exchanges.at(-1);
  // Earlier exchanges keep their object, so their memoized items do not redraw.
  const updateLastAnswer = (
    update: (answer: CopilotExchange["answer"]) => CopilotExchange["answer"],
  ) =>
    setExchanges((current) =>
      current.map((exchange, index) =>
        index === current.length - 1
          ? { ...exchange, answer: update(exchange.answer) }
          : exchange,
      ),
    );
  const answerLast = (answer: CopilotExchange["answer"]) =>
    updateLastAnswer(() => answer);
  const ask = useMutation(trpc.booking.askSchedule.mutationOptions());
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
        answerLast({ kind: "saved", clientName });
        await refresh();
      },
      onError: (error, sent) => {
        // The card shows the error, but a closed panel does not show the card.
        if (!open)
          toast.error("No se guardó el turno", {
            description: errorMessage(error),
          });
        // The visit ended (or not) since the card was built.
        if (error.data?.code === "UNPROCESSABLE_CONTENT")
          updateLastAnswer((answer) =>
            answer?.kind === "proposal"
              ? {
                  ...answer,
                  proposal: {
                    ...answer.proposal,
                    historical: !sent.historical,
                  },
                }
              : answer,
          );
      },
    }),
  );

  const askCopilot = (asked: string) => {
    // The model keeps no memory between questions, so one that needs more
    // goes back to the field to be completed (never over newer typing).
    const returnToField = () => setPrompt((current) => current || asked);
    setExchanges((current) => [
      ...discardProposal(current),
      { question: asked },
    ]);
    create.reset();
    ask.mutate(
      { prompt: asked },
      {
        onSuccess: (answer) => {
          answerLast(answer);
          if (answer.kind === "clarify") returnToField();
        },
        onError: () => {
          answerLast({ kind: "failed" });
          returnToField();
        },
      },
    );
  };
  const confirmProposal = () => {
    if (last?.answer?.kind !== "proposal" || create.isPending) return;
    const { serviceId, startsAt, clientName, historical } =
      last.answer.proposal;
    create.mutate({ serviceId, startsAt, clientName, historical });
  };
  const cancelProposal = () => {
    setExchanges(discardProposal);
    create.reset();
  };
  const restart = () => {
    // A question given back untouched goes away with its answer; new typing stays.
    setPrompt((current) => (current === last?.question ? "" : current));
    setExchanges([]);
    create.reset();
  };

  return (
    <AgendaCopilot
      open={open}
      onOpenChange={setOpen}
      prompt={prompt}
      onPromptChange={setPrompt}
      exchanges={exchanges}
      onAsk={askCopilot}
      onRestart={restart}
      proposalActions={{
        pending: create.isPending,
        error: create.error ? errorMessage(create.error) : undefined,
        onConfirm: confirmProposal,
        onCancel: cancelProposal,
      }}
    />
  );
}
