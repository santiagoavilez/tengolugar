import { XIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

export function DraftNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted px-3 py-1">
      <p role="status" className="text-sm font-medium">
        Ya cargamos tu servicio y tus horarios
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0"
        aria-label="Cerrar aviso"
        onClick={onDismiss}
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
