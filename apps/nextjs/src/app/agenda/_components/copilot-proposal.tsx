import type { RouterOutputs } from "@acme/api";
import { Button } from "@acme/ui/button";

import { formatPrice } from "~/lib/service-format";

type AppointmentProposal = Extract<
  RouterOutputs["booking"]["askSchedule"],
  { kind: "proposal" }
>["proposal"];

export function CopilotProposal({
  proposal,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  proposal: AppointmentProposal;
  pending: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const date = new Intl.DateTimeFormat("es-AR", {
    timeZone: proposal.timezone,
    dateStyle: "full",
  }).format(proposal.startsAt);
  const time = new Intl.DateTimeFormat("es-AR", {
    timeZone: proposal.timezone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).format(proposal.startsAt);

  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <h3 className="font-semibold">
        {proposal.historical
          ? `Registrar turno ya realizado de ${proposal.clientName}`
          : `Agendar a ${proposal.clientName}`}
      </h3>
      <p>
        {date} a las {time} · {proposal.serviceName} ·{" "}
        {formatPrice(proposal.price)} · {proposal.durationMin} min
      </p>
      {proposal.serviceDefaulted ? (
        <p className="text-xs text-muted-foreground">
          Servicio elegido por defecto
        </p>
      ) : null}
      {proposal.historical ? (
        <p className="text-xs text-muted-foreground">
          Quedará como turno completado.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={onConfirm}>
          {pending ? "Guardando…" : "Confirmar"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
