import {
  CalendarDaysIcon,
  ClipboardListIcon,
  UserPlusIcon,
} from "lucide-react";

const SUGGESTION =
  "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const ICON =
  "flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background text-primary";
export const COPILOT_SUGGESTIONS = [
  { label: "¿Cómo tengo la agenda mañana?", icon: CalendarDaysIcon },
  {
    label: "Agendar un cliente",
    opening: "Agendame a ",
    icon: UserPlusIcon,
  },
  { label: "Registrar el día", opening: "Hoy hice ", icon: ClipboardListIcon },
] as const;

export type CopilotSuggestion = (typeof COPILOT_SUGGESTIONS)[number];

/** What the empty panel offers: one question to send and two to complete. */
export function CopilotGreeting({
  onSelect,
}: {
  onSelect: (suggestion: CopilotSuggestion) => void;
}) {
  return (
    <div className="space-y-5">
      <p className="text-2xl font-bold tracking-tight">
        Hola, ¿en qué te ayudo?
      </p>
      <div className="divide-y-2 divide-background overflow-hidden rounded-2xl bg-secondary">
        {COPILOT_SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion.label}
            type="button"
            className={SUGGESTION}
            onClick={() => onSelect(suggestion)}
          >
            <span aria-hidden className={ICON}>
              <suggestion.icon className="size-5" />
            </span>
            {suggestion.label}
          </button>
        ))}
      </div>
    </div>
  );
}
