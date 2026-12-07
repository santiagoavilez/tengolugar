import type { ComponentProps } from "react";

import type { RouterOutputs } from "@acme/api";

import { CopilotProposal } from "./copilot-proposal";

export type CopilotResult = RouterOutputs["booking"]["askSchedule"];

export interface CopilotAnswerProps {
  pending: boolean;
  failed: boolean;
  savedClientName?: string;
  result?: CopilotResult;
  proposalActions: Omit<ComponentProps<typeof CopilotProposal>, "proposal">;
}

const bookingLabel = (kind: string, serviceName: string | null) => {
  if (kind === "block") return "Bloqueo";
  const name = serviceName?.trim();
  if (name) return name;
  return "Turno";
};

export function CopilotAnswer({
  pending,
  failed,
  savedClientName,
  result,
  proposalActions,
}: CopilotAnswerProps) {
  if (pending) return <p>Consultando la agenda…</p>;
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

  const time = new Intl.DateTimeFormat("es-AR", {
    timeZone: result.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <>
      <p className="font-medium">Agenda del {result.date}</p>
      {result.bookings.length === 0 ? (
        <p>No hay turnos ni bloqueos para esa fecha.</p>
      ) : (
        <ul>
          {result.bookings.map((booking, index) => (
            <li key={`${booking.startsAt.toISOString()}-${index}`}>
              {time.format(booking.startsAt)}–{time.format(booking.endsAt)} ·{" "}
              {bookingLabel(booking.kind, booking.serviceName)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
