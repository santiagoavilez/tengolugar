import { BellIcon } from "@radix-ui/react-icons";

import { cn } from "@acme/ui";

import type { PushStatus } from "~/lib/use-push-notifications";

const PILL =
  "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60";

/**
 * Always-visible push state: one tap turns notices on; when they are on (or
 * cannot be turned on here) it opens the details instead.
 */
export function PushButton(props: {
  status: PushStatus;
  isWorking: boolean;
  /** The last enable/disable failed: the details say why and offer to retry. */
  failed?: boolean;
  onEnable: () => void;
  onOpenDetails: () => void;
}) {
  const { status } = props;

  if (status === "loading")
    return (
      <span
        aria-hidden
        className="h-10 w-36 animate-pulse rounded-full bg-secondary"
      />
    );

  if (status === "off" && !props.failed)
    return (
      <button
        type="button"
        disabled={props.isWorking}
        onClick={props.onEnable}
        className={cn(PILL, "bg-primary text-primary-foreground shadow-sm")}
      >
        <BellIcon aria-hidden className="size-4" />
        {props.isWorking ? "Activando…" : "Activar avisos"}
      </button>
    );

  const on = status === "on";
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={props.onOpenDetails}
      className={cn(
        PILL,
        on
          ? "bg-primary/10 text-primary hover:bg-primary/15"
          : "border border-destructive/40 text-destructive hover:bg-destructive/5",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full",
          on ? "bg-primary" : "bg-destructive",
        )}
      />
      {on ? "Avisos activados" : "Avisos desactivados"}
    </button>
  );
}
