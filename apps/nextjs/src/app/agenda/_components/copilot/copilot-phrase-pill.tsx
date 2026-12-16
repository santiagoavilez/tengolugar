import { useEffect, useState } from "react";

import type { CopilotSuggestion } from "./copilot-greeting";
import { COPILOT_SUGGESTIONS } from "./copilot-greeting";

export function CopilotPhrasePill({
  disabled,
  onSelect,
}: {
  disabled: boolean;
  onSelect: (suggestion: CopilotSuggestion) => void;
}) {
  const [index, setIndex] = useState(0);
  const suggestion = COPILOT_SUGGESTIONS[index] ?? COPILOT_SUGGESTIONS[0];

  useEffect(() => {
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % COPILOT_SUGGESTIONS.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(suggestion)}
      aria-haspopup="dialog"
      className="pointer-events-auto min-h-11 min-w-0 self-center rounded-full border bg-background px-3 py-2 text-sm font-medium shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
    >
      {suggestion.label}
    </button>
  );
}
