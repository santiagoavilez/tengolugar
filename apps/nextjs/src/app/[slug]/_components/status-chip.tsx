import { cn } from "@acme/ui";

/** "Abierto ahora · Cierra a las 20:00" / "Cerrado · Abre mañana 9:00". */
export function StatusChip(props: { open: boolean; label: string }) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold",
        props.open
          ? "bg-primary/10 text-primary"
          : "bg-orange-50 text-orange-900",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full",
          props.open ? "bg-primary" : "bg-orange-700",
        )}
      />
      {props.label}
    </p>
  );
}
