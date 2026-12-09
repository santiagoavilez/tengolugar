import type { ComponentProps } from "react";

import type { RouterOutputs } from "@acme/api";

import { CopilotProposal } from "./copilot-proposal";
import { CopilotSchedule } from "./copilot-schedule";

export type CopilotResult = RouterOutputs["booking"]["askSchedule"];
type Proposal = Extract<CopilotResult, { kind: "proposal" }>["proposal"];

export interface CopilotExchange {
  question: string;
  /**
   * Missing while the copilot is answering. Only the last exchange can hold a
   * "proposal"; it becomes "saved" or "discarded".
   */
  answer?:
    | CopilotResult
    | { kind: "failed" }
    | { kind: "saved"; clientName: string }
    | { kind: "discarded"; proposal: Proposal };
}

/** Picks what to show for one question: one branch per kind of answer. */
export function CopilotAnswer({
  answer,
  proposalActions,
}: {
  answer: CopilotExchange["answer"];
  /** Missing on earlier exchanges, whose cards are history. */
  proposalActions?: ComponentProps<typeof CopilotProposal>["actions"];
}) {
  if (!answer)
    return <p className="text-muted-foreground">Consultando la agenda…</p>;
  if (answer.kind === "failed")
    return (
      <p>No se pudo consultar el asistente. La agenda sigue disponible.</p>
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

  return <CopilotSchedule schedule={answer} />;
}
