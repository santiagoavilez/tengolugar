import type { RouterOutputs } from "@acme/api";
import { Button } from "@acme/ui/button";

import { timeOf } from "~/lib/schedule-exceptions";
import { formatDuration, formatPrice } from "~/lib/service-format";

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

  return (
    <div className="space-y-4 rounded-2xl border p-4 shadow-sm">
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
      {proposal.historical ? (
        <p className="text-sm text-muted-foreground">
          Quedará como turno completado.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={pending}
          onClick={onCancel}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          className="h-11"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? "Guardando…" : "Confirmar"}
        </Button>
      </div>
    </div>
  );
}
