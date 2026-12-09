import type { ComponentProps } from "react";

import type { RouterOutputs } from "@acme/api";
import { cn } from "@acme/ui";

import { timeOf } from "~/lib/schedule-exceptions";
import { formatDuration, formatPrice } from "~/lib/service-format";
import { ProposalActions } from "./proposal-actions";

type AppointmentProposal = Extract<
  RouterOutputs["booking"]["askSchedule"],
  { kind: "proposal" }
>["proposal"];

/** The card of a drafted turn. Without `actions` it is history: nothing to press. */
export function CopilotProposal({
  proposal,
  actions,
}: {
  proposal: AppointmentProposal;
  actions?: Omit<ComponentProps<typeof ProposalActions>, "historical">;
}) {
  const date = new Intl.DateTimeFormat("es-AR", {
    timeZone: proposal.timezone,
    dateStyle: "full",
  }).format(proposal.startsAt);

  return (
    <div
      className={cn(
        "space-y-4 rounded-2xl border p-4",
        actions ? "shadow-sm" : "border-dashed text-muted-foreground",
      )}
    >
      <h3 className="break-words text-lg font-bold leading-snug">
        {proposal.historical
          ? `Registrar turno ya realizado de ${proposal.clientName}`
          : `Agendar a ${proposal.clientName}`}
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Cuándo</dt>
        <dd className="font-medium first-letter:uppercase">
          {date}{" "}
          <span className="whitespace-nowrap">
            a las {timeOf(proposal.startsAt, proposal.timezone)}
          </span>
        </dd>
        <dt className="text-muted-foreground">Servicio</dt>
        <dd className="min-w-0 break-words font-medium">
          {proposal.serviceName} · {formatDuration(proposal.durationMin)}
          {proposal.serviceDefaulted ? (
            <span className="block text-xs font-normal text-muted-foreground">
              Servicio elegido por defecto
            </span>
          ) : null}
        </dd>
        <dt className="text-muted-foreground">Precio</dt>
        <dd className="font-medium">{formatPrice(proposal.price)}</dd>
      </dl>
      {actions ? (
        <ProposalActions historical={proposal.historical} {...actions} />
      ) : (
        <p className="text-sm text-muted-foreground">Propuesta descartada.</p>
      )}
    </div>
  );
}
