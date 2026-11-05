import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";

import { formatDayTitle } from "~/lib/agenda-day";

/** Day title with previous / next / today controls. */
export function DayHeader(props: {
  date: string;
  today: string;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Día anterior"
        onClick={props.onPrevious}
      >
        <ChevronLeftIcon />
      </Button>
      <h2
        aria-live="polite"
        className="flex-1 text-center text-base font-semibold"
      >
        {formatDayTitle(props.date, props.today)}
      </h2>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Día siguiente"
        onClick={props.onNext}
      >
        <ChevronRightIcon />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={props.date === props.today}
        onClick={props.onToday}
      >
        Hoy
      </Button>
    </div>
  );
}
