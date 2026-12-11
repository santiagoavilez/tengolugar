import type { ComponentProps } from "react";

import type { RouterOutputs } from "@acme/api";

import { CopilotDayLog } from "./copilot-day-log";
import { CopilotProposal } from "./copilot-proposal";
import { CopilotSchedule } from "./copilot-schedule";

export type CopilotResult = RouterOutputs["booking"]["askSchedule"];
type Proposal = Extract<CopilotResult, { kind: "proposal" }>["proposal"];
type DayLog = Extract<CopilotResult, { kind: "day_log" }>;

/** A row of the day log as the professional edits it; `error` is its last saving error. */
export type DayLogRow = DayLog["rows"][number] & {
  clientPhone: string;
  error?: string;
};
/**
 * The rows still to save, how many earlier confirmations already saved, and
 * the proposed rows matching the rows still to save (to tell a corrected log
 * apart), and whether an earlier confirmation already sent corrected rows.
 */
export type EditableDayLog = Omit<DayLog, "rows"> & {
  rows: DayLogRow[];
  saved: number;
  proposedRows: DayLog["rows"];
  edited: boolean;
};

export interface CopilotExchange {
  question: string;
  /**
   * Missing while the copilot is answering. Only the last exchange can hold a
   * "proposal" or a "day_log"; they become "saved"/"logged" or discarded.
   */
  answer?:
    | Exclude<CopilotResult, DayLog>
    | EditableDayLog
    | { kind: "failed"; message?: string }
    | { kind: "saved"; clientName: string }
    | { kind: "discarded"; proposal: Proposal }
    | { kind: "discarded_day_log"; log: EditableDayLog }
    | { kind: "logged"; count: number };
}

/** Picks what to show for one question: one branch per kind of answer. */
export function CopilotAnswer({
  answer,
  proposalActions,
}: {
  answer: CopilotExchange["answer"];
  /** Missing on earlier exchanges, whose cards are history. */
  proposalActions?: ComponentProps<typeof CopilotProposal>["actions"] &
    ComponentProps<typeof CopilotDayLog>["actions"];
}) {
  if (!answer)
    return <p className="text-muted-foreground">Consultando la agenda…</p>;
  if (answer.kind === "failed")
    return (
      <p>
        {answer.message ??
          "No se pudo consultar el asistente. La agenda sigue disponible."}
      </p>
    );
  if (answer.kind === "saved")
    return <p>Listo, agendé el turno de {answer.clientName}.</p>;
  if (answer.kind === "clarify")
    return (
      <p>
        {answer.question ?? "Indica una sola fecha. Por ejemplo: «mañana»."}
      </p>
    );
  if (answer.kind === "proposal")
    return (
      <CopilotProposal proposal={answer.proposal} actions={proposalActions} />
    );
  if (answer.kind === "discarded")
    return <CopilotProposal proposal={answer.proposal} />;
  if (answer.kind === "day_log")
    return <CopilotDayLog log={answer} actions={proposalActions} />;
  if (answer.kind === "discarded_day_log")
    return <CopilotDayLog log={answer.log} />;
  if (answer.kind === "logged")
    return (
      <p>
        Listo, registré {answer.count}{" "}
        {answer.count === 1 ? "turno realizado" : "turnos realizados"}.
      </p>
    );

  return <CopilotSchedule schedule={answer} />;
}
