import { XIcon } from "lucide-react";

import type { AccessStatus } from "@acme/db/access-rules";
import { getAccessState } from "@acme/db/access-rules";

// Access is sold in Argentina: the date reads the same for every barber.
const TIME_ZONE = "America/Argentina/Buenos_Aires";
const dayMonth = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "long",
  timeZone: TIME_ZONE,
});

/**
 * The panel's access notice: a warning in the last 5 days and the 10 grace
 * days of paid access, the Free plan once access lapsed, and "solo lectura"
 * once suspended (the API refuses changes then). Only the Free notice can be
 * closed (`onDismiss`); the container brings it back a week later.
 */
export function AccessBanner(props: {
  accessStatus: AccessStatus;
  accessUntil: Date;
  now: Date;
  whatsapp: string;
  freeDismissed?: boolean;
  onDismiss?: () => void;
}) {
  const { state } = getAccessState(props, props.now);
  if (state === "ok") return null;
  if (state === "free" && props.freeDismissed) return null;

  const what = props.accessStatus === "trial" ? "Tu prueba" : "Tu acceso";
  const ended = props.accessUntil.getTime() < props.now.getTime();
  const date = dayMonth.format(props.accessUntil);
  const text =
    state === "expired"
      ? "Tu cuenta está en solo lectura."
      : state === "free"
        ? `${what} terminó: estás en el plan Free. Escribime por WhatsApp para pasar a Básico o Pro.`
        : props.accessStatus === "trial"
          ? `Tu prueba vence el ${date}. Después seguís en el plan Free; escribime por WhatsApp para pasar a Básico o Pro.`
          : `${what} ${ended ? "venció" : "vence"} el ${date}. Escribime por WhatsApp para seguir.`;
  const href = `https://wa.me/${props.whatsapp}?text=${encodeURIComponent(
    "Hola, quiero seguir usando Tengo Lugar.",
  )}`;

  return (
    <div
      role="status"
      className={
        state === "expired"
          ? "bg-destructive px-4 py-2 text-center text-sm text-white"
          : "bg-amber-100 px-4 py-2 text-center text-sm text-amber-950"
      }
    >
      <span>{text}</span>{" "}
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="font-semibold underline underline-offset-2"
      >
        Escribir por WhatsApp
      </a>
      {state === "free" && props.onDismiss && (
        <button
          type="button"
          aria-label="Cerrar aviso"
          onClick={props.onDismiss}
          className="-my-2 ml-1 inline-flex size-11 items-center justify-center align-middle"
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}
