import { Button } from "@acme/ui/button";

import type { PushStatus } from "~/lib/use-push-notifications";

const MESSAGES: Record<Exclude<PushStatus, "loading">, string> = {
  off: "Recibí un aviso en este dispositivo cuando un cliente reserva o cancela un turno.",
  on: "Los avisos están activados en este dispositivo.",
  "needs-install":
    "En iPhone, primero agregá la app a tu pantalla de inicio (Compartir → Agregar a inicio) y abrila desde ahí.",
  unsupported: "Este navegador no puede recibir avisos.",
  denied:
    "Bloqueaste los avisos para esta página. Habilitalos desde la configuración del navegador.",
  unavailable: "Los avisos todavía no están disponibles.",
  error: "No pudimos revisar los avisos de este dispositivo.",
};

/** What push notices do on this device and how to turn them on/off (presentational; the sheet around it has the title). */
export function PushSettings(props: {
  status: PushStatus;
  isWorking: boolean;
  error?: string;
  onEnable: () => void;
  onDisable: () => void;
  onRetry?: () => void;
}) {
  const { status } = props;

  return (
    <div className="space-y-4">
      {status !== "loading" && (
        <p className="text-muted-foreground">{MESSAGES[status]}</p>
      )}
      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}
      {status === "off" && (
        <Button
          type="button"
          size="lg"
          className="h-14 w-full rounded-xl text-base font-bold"
          disabled={props.isWorking}
          onClick={props.onEnable}
        >
          {props.isWorking ? "Activando..." : "Activar avisos"}
        </Button>
      )}
      {status === "error" && (
        <Button type="button" variant="outline" onClick={props.onRetry}>
          Reintentar
        </Button>
      )}
      {status === "on" && (
        <Button
          type="button"
          size="lg"
          className="h-14 w-full rounded-xl text-base font-bold"
          variant="outline"
          disabled={props.isWorking}
          onClick={props.onDisable}
        >
          {props.isWorking ? "Desactivando..." : "Desactivar"}
        </Button>
      )}
    </div>
  );
}
