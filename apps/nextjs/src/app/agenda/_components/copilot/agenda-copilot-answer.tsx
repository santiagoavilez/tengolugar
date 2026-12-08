import type { ComponentProps } from "react";

import type { RouterOutputs } from "@acme/api";

import { CopilotProposal } from "./copilot-proposal";
import { CopilotSchedule } from "./copilot-schedule";

export type CopilotResult = RouterOutputs["booking"]["askSchedule"];

export interface CopilotAnswerProps {
  pending: boolean;
  failed: boolean;
  savedClientName?: string;
  result?: CopilotResult;
  proposalActions: Omit<ComponentProps<typeof CopilotProposal>, "proposal">;
}

/** Picks what to show for the last question: one branch per kind of answer. */
export function CopilotAnswer({
  pending,
  failed,
  savedClientName,
  result,
  proposalActions,
}: CopilotAnswerProps) {
  if (pending)
    return <p className="text-muted-foreground">Consultando la agenda…</p>;
  if (failed)
    return (
      <p>No se pudo consultar el asistente. La agenda sigue disponible.</p>
    );
  if (savedClientName)
    return <p>Listo, agendé el turno de {savedClientName}.</p>;
  if (!result) return null;
  if (result.kind === "clarify")
    return (
      <p>
        {result.question ?? "Indica una sola fecha. Por ejemplo: «mañana»."}
      </p>
    );
  if (result.kind === "proposal")
    return <CopilotProposal proposal={result.proposal} {...proposalActions} />;

  return <CopilotSchedule schedule={result} />;
}
