import {
  CalendarDaysIcon,
  ClipboardListIcon,
  UserPlusIcon,
} from "lucide-react";

const SUGGESTION =
  "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const ICON =
  "flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background text-primary";
const TOMORROW = "¿Cómo tengo la agenda mañana?";

/** What the empty panel offers: one question to send and two to complete. */
export function CopilotGreeting(props: {
  onAsk: (prompt: string) => void;
  onStartBooking: () => void;
  onStartDayLog: () => void;
}) {
  return (
    <div className="space-y-5">
      <p className="text-2xl font-bold tracking-tight">
        Hola, ¿en qué te ayudo?
      </p>
      <div className="divide-y-2 divide-background overflow-hidden rounded-2xl bg-secondary">
        <button
          type="button"
          className={SUGGESTION}
          onClick={() => props.onAsk(TOMORROW)}
        >
          <span aria-hidden className={ICON}>
            <CalendarDaysIcon className="size-5" />
          </span>
          {TOMORROW}
        </button>
        <button
          type="button"
          className={SUGGESTION}
          onClick={props.onStartBooking}
        >
          <span aria-hidden className={ICON}>
            <UserPlusIcon className="size-5" />
          </span>
          Agendar un cliente
        </button>
        <button
          type="button"
          className={SUGGESTION}
          onClick={props.onStartDayLog}
        >
          <span aria-hidden className={ICON}>
            <ClipboardListIcon className="size-5" />
          </span>
          Registrar el día
        </button>
      </div>
    </div>
  );
}
