"use client";

import { useState } from "react";
import { PlusIcon, TrashIcon } from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";

import type { ExceptionKind } from "~/lib/schedule-exceptions";
import { formatException } from "~/lib/schedule-exceptions";

export interface ExceptionItem {
  id: string;
  kind: ExceptionKind;
  startsAt: Date;
  endsAt: Date;
  note: string | null;
}

export function ExceptionList(props: {
  exceptions: readonly ExceptionItem[];
  timeZone: string;
  now: Date;
  onAdd: () => void;
  onDelete: (id: string) => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <section
      aria-labelledby="exceptions-title"
      className="space-y-4 rounded-xl border bg-card p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="exceptions-title" className="font-semibold">
            Días libres y vacaciones
          </h2>
          <p className="text-sm text-muted-foreground">
            En estos momentos no se puede reservar. Próximos 90 días.
          </p>
        </div>
        <Button size="sm" onClick={props.onAdd}>
          <PlusIcon aria-hidden />
          Agregar
        </Button>
      </div>

      {props.exceptions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No tenés días libres ni vacaciones cargados.
        </p>
      ) : (
        <ul aria-label="Días libres y vacaciones" className="divide-y">
          {props.exceptions.map((exception) => (
            <li
              key={exception.id}
              className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 text-sm">
                <p className="font-medium">
                  {formatException(exception, props.timeZone, props.now)}
                </p>
                {exception.note && (
                  <p className="truncate text-muted-foreground">
                    {exception.note}
                  </p>
                )}
              </div>
              {confirming === exception.id ? (
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      setConfirming(null);
                      props.onDelete(exception.id);
                    }}
                  >
                    Sí, eliminar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirming(null)}
                  >
                    No
                  </Button>
                </div>
              ) : (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Eliminar ${formatException(exception, props.timeZone, props.now)}`}
                  onClick={() => setConfirming(exception.id)}
                >
                  <TrashIcon aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
