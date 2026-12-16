import type { ReactNode, RefObject } from "react";
import { useEffect, useId, useRef } from "react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

const TITLE = "¡Nuevo! Tu asistente";

export function CopilotSpotlight({
  active,
  launcherRef,
  onDismiss,
  children,
}: {
  active: boolean;
  launcherRef: RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const understood = useRef<HTMLButtonElement>(null);
  const description = useId();

  useEffect(() => {
    if (active) understood.current?.focus();
  }, [active]);

  return (
    <div
      role={active ? "dialog" : undefined}
      aria-modal={active || undefined}
      aria-label={active ? TITLE : undefined}
      aria-describedby={active ? description : undefined}
      onKeyDown={(event) => {
        if (!active) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onDismiss();
        }
        if (event.key === "Tab") {
          event.preventDefault();
          if (event.target === understood.current) launcherRef.current?.focus();
          else understood.current?.focus();
        }
      }}
      className={cn(
        "pointer-events-none fixed inset-x-4 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] flex items-end justify-end gap-3",
        // Stay above agenda navigation, but below existing modals.
        active ? "z-[45]" : "z-30",
      )}
    >
      {active && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            aria-label="Cerrar aviso del asistente"
            className="pointer-events-auto fixed inset-0"
            onClick={onDismiss}
          />
          <div className="pointer-events-auto relative z-10 max-w-xs space-y-2 rounded-2xl bg-background p-3 shadow-lg">
            <p className="font-bold">{TITLE}</p>
            <p id={description} className="text-sm text-muted-foreground">
              Preguntale por tu agenda, agendá clientes o registrá el día
              escribiendo o hablando como en WhatsApp.
            </p>
            <Button ref={understood} type="button" onClick={onDismiss}>
              Entendido
            </Button>
          </div>
        </>
      )}
      {children}
    </div>
  );
}
