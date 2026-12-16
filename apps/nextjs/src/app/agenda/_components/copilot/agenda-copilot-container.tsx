"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import type {
  CopilotExchange,
  DayLogRow,
  EditableDayLog,
} from "./agenda-copilot-answer";
import { zonedInstant } from "~/lib/schedule-exceptions";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { useRefreshAgenda } from "../use-refresh-agenda";
import { AgendaCopilot } from "./agenda-copilot";

/** Closes an unconfirmed card, so only the last exchange can be confirmed. */
const discardProposal = (exchanges: CopilotExchange[]): CopilotExchange[] =>
  exchanges.map((exchange) => {
    const { answer } = exchange;
    if (answer?.kind === "proposal")
      return { ...exchange, answer: { ...answer, kind: "discarded" } };
    if (answer?.kind === "day_log")
      return {
        ...exchange,
        answer: { kind: "discarded_day_log", log: answer },
      };
    return exchange;
  });

/** What keeps a row from being sent, checked before any request. */
const rowProblem = (row: DayLogRow) => {
  if (row.clientName.trim() === "") return "Ingresá el nombre del cliente";
  if (!/^\d{2}:\d{2}$/.test(row.time)) return "Ingresá la hora";
  if (!row.serviceId) return "Elegí el servicio";
  return undefined;
};

/** True when a row differs from what the copilot proposed; a phone is theirs to add. */
const differs = (
  row: DayLogRow,
  proposed: EditableDayLog["proposedRows"][number] | undefined,
) =>
  row.clientName.trim() !== proposed?.clientName.trim() ||
  row.time !== proposed.time ||
  row.serviceId !== proposed.serviceId;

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
  // The day log saves row by row through the same mutation as one proposal.
  const logVisit = useMutation(
    trpc.booking.createAppointment.mutationOptions(),
  );
  const markDone = useMutation(trpc.booking.markAttendance.mutationOptions());
  // Measures how good the copilot's cards are; a failed report never reaches the professional.
  const report = useMutation(
    trpc.booking.resolveCopilotAnswer.mutationOptions(),
  );
  const resolveCard = (
    resolution: "confirmed" | "edited" | "cancelled" | "replaced",
    answer = last?.answer,
  ) => {
    if (answer?.kind !== "proposal" && answer?.kind !== "day_log") return;
    // A day log left after saving some rows dropped the rest: a correction.
    const partlySaved =
      answer.kind === "day_log" &&
      answer.saved > 0 &&
      (resolution === "cancelled" || resolution === "replaced");
    // Missing when the provider reported no usage, so nothing was metered.
    if (!("usageId" in answer)) return;
    report.mutate({
      usageId: answer.usageId,
      resolution: partlySaved ? "edited" : resolution,
    });
  };
  const [logging, setLogging] = useState(false);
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
    resolveCard("replaced");
    setExchanges((current) => [
      ...discardProposal(current),
      { question: asked },
    ]);
    create.reset();
    ask.mutate(
      { prompt: asked },
      {
        onSuccess: (answer) => {
          answerLast(
            answer.kind === "day_log"
              ? {
                  ...answer,
                  rows: answer.rows.map((row) => ({ ...row, clientPhone: "" })),
                  saved: 0,
                  proposedRows: answer.rows,
                  edited: false,
                }
              : answer,
          );
          if (answer.kind === "clarify") returnToField();
        },
        onError: (error) => {
          // The limits say when to retry and the spent global budget that the
          // agenda still works; the API words both. Any other failure stays
          // generic, since its text may be technical.
          const code = error.data?.code;
          answerLast(
            code === "TOO_MANY_REQUESTS" || code === "SERVICE_UNAVAILABLE"
              ? { kind: "failed", message: error.message }
              : { kind: "failed" },
          );
          returnToField();
        },
      },
    );
  };
  const confirmDayLog = async (log: EditableDayLog) => {
    // Kept across retries, since the card is reported once its last row is
    // saved. A removed row counts; a changed one only once it saves, so an
    // edit that failed and was undone does not.
    let edited = log.edited || log.rows.length !== log.proposedRows.length;
    setLogging(true);
    let saved = log.saved;
    let overlaps = false;
    const failed: DayLogRow[] = [];
    // The proposed row of each failed one, so a retry compares like with like.
    const failedProposed: EditableDayLog["proposedRows"] = [];
    // One at a time: each row is its own save, and a failure keeps only that row.
    for (const [index, row] of log.rows.entries()) {
      const keep = (error: string | undefined) => {
        failed.push({ ...row, error });
        const proposed = log.proposedRows[index];
        if (proposed) failedProposed.push(proposed);
      };
      const problem = rowProblem(row);
      if (problem || !row.serviceId) {
        keep(problem);
        continue;
      }
      try {
        const booking = await logVisit.mutateAsync({
          serviceId: row.serviceId,
          startsAt: zonedInstant(log.date, row.time, log.timezone),
          clientName: row.clientName,
          ...(row.clientPhone.trim() ? { clientPhone: row.clientPhone } : {}),
          historical: true,
        });
        // A visit that was already booked comes back as found, still confirmed: logging it means it happened.
        if (booking.status === "confirmed")
          await markDone.mutateAsync({ id: booking.id, status: "completed" });
        saved += 1;
        edited ||= differs(row, log.proposedRows[index]);
        overlaps ||= booking.overlapWarning;
      } catch (error) {
        keep(errorMessage(error as Parameters<typeof errorMessage>[0]));
      }
    }
    setLogging(false);
    if (overlaps)
      toast.warning(
        "Alguna visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
        { position: "top-center" },
      );
    answerLast(
      failed.length > 0
        ? { ...log, rows: failed, proposedRows: failedProposed, saved, edited }
        : { kind: "logged", count: saved },
    );
    // Before the refresh, which can outlive the panel.
    // shortcut: a log that saved some rows and failed others after the
    // professional left the agenda is never reported (the card is gone, so it
    // stays unresolved, not edited); report on unmount if it shows in the data.
    if (failed.length === 0) resolveCard(edited ? "edited" : "confirmed", log);
    if (saved !== log.saved) await refresh();
  };
  const editDayLog = (rows: DayLogRow[]) =>
    updateLastAnswer((answer) =>
      answer?.kind === "day_log" ? { ...answer, rows } : answer,
    );
  const confirmProposal = () => {
    if (create.isPending || logging) return;
    if (last?.answer?.kind === "day_log") {
      void confirmDayLog(last.answer);
      return;
    }
    if (last?.answer?.kind !== "proposal") return;
    const answer = last.answer;
    const { serviceId, startsAt, clientName, historical } = answer.proposal;
    // Only a saved turn counts: a failed save can still end cancelled. Not a
    // per-call onSuccess: TanStack skips it once the panel unmounts.
    create.mutateAsync({ serviceId, startsAt, clientName, historical }).then(
      () => resolveCard("confirmed", answer),
      // onError above already shows it.
      () => undefined,
    );
  };
  const cancelProposal = () => {
    resolveCard("cancelled");
    setExchanges(discardProposal);
    create.reset();
  };
  const restart = () => {
    // A question given back untouched goes away with its answer; new typing stays.
    setPrompt((current) => (current === last?.question ? "" : current));
    resolveCard("cancelled");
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
        pending: create.isPending || logging,
        error: create.error ? errorMessage(create.error) : undefined,
        onConfirm: confirmProposal,
        onCancel: cancelProposal,
        onEditLog: editDayLog,
      }}
    />
  );
}
