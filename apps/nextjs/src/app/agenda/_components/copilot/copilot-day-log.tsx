import { Trash2Icon } from "lucide-react";

import { cn } from "@acme/ui";
import { Input } from "@acme/ui/input";

import type { DayLogRow, EditableDayLog } from "./agenda-copilot-answer";
import { longDate } from "~/lib/schedule-exceptions";
import { formatPrice } from "~/lib/service-format";
import { ProposalActions } from "./proposal-actions";

/**
 * The editable table of a day's done visits. Without `actions` it is history:
 * the rows as they were, nothing to edit or press.
 */
export function CopilotDayLog({
  log,
  actions,
}: {
  log: EditableDayLog;
  actions?: {
    pending: boolean;
    onConfirm: () => void;
    onCancel: () => void;
    onEditLog: (rows: DayLogRow[]) => void;
  };
}) {
  const priceOf = (serviceId: string | null) =>
    log.services.find(({ id }) => id === serviceId)?.price;
  const edit = (index: number, change: Partial<DayLogRow>) =>
    actions?.onEditLog(
      log.rows.map((row, at) => (at === index ? { ...row, ...change } : row)),
    );
  const remove = (index: number) =>
    actions?.onEditLog(log.rows.filter((_, at) => at !== index));
  const count = log.rows.length;

  return (
    <div
      className={cn(
        "space-y-4 rounded-2xl border p-4",
        actions ? "shadow-sm" : "border-dashed text-muted-foreground",
      )}
    >
      <div className="space-y-1">
        <h3 className="text-lg font-bold leading-snug">
          Registrar {count}{" "}
          {count === 1 ? "turno realizado" : "turnos realizados"}
        </h3>
        <p className="text-sm first-letter:uppercase">{longDate(log.date)}</p>
        {log.saved > 0 ? (
          <p className="text-sm">
            Se{" "}
            {log.saved === 1
              ? "guardó 1 turno"
              : `guardaron ${log.saved} turnos`}
            . Corregí los que quedan y confirmá de nuevo.
          </p>
        ) : null}
      </div>

      {actions ? (
        // Locked while saving: the save sends the rows as they were on Confirmar.
        <fieldset disabled={actions.pending} className="min-w-0">
          <ol className="space-y-3">
            {log.rows.map((row, index) => {
              const name = row.clientName.trim() || `cliente ${index + 1}`;
              const price = priceOf(row.serviceId);
              return (
                // Rows are only edited or removed, never reordered.
                <li
                  key={index}
                  className="space-y-2 rounded-xl bg-secondary/50 p-3"
                >
                  <div className="flex gap-2">
                    <Input
                      aria-label={`Cliente ${index + 1}`}
                      value={row.clientName}
                      maxLength={255}
                      onChange={(event) =>
                        edit(index, { clientName: event.target.value })
                      }
                      className="h-11 min-w-0 flex-1 bg-background"
                    />
                    <Input
                      type="time"
                      aria-label={`Hora de ${name}`}
                      value={row.time}
                      onChange={(event) =>
                        edit(index, { time: event.target.value })
                      }
                      className="h-11 w-28 bg-background"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Servicio de ${name}`}
                      value={row.serviceId ?? ""}
                      onChange={(event) =>
                        edit(index, { serviceId: event.target.value || null })
                      }
                      className="h-11 min-w-0 flex-1 rounded-md border bg-background px-3"
                    >
                      <option value="">Elegí el servicio</option>
                      {log.services.map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                    </select>
                    <span className="w-20 shrink-0 text-right text-sm font-medium">
                      {price === undefined ? "—" : formatPrice(price)}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      aria-label={`Teléfono de ${name}`}
                      placeholder="Teléfono (opcional)"
                      value={row.clientPhone}
                      maxLength={50}
                      onChange={(event) =>
                        edit(index, { clientPhone: event.target.value })
                      }
                      className="h-11 min-w-0 flex-1 bg-background"
                    />
                    {count > 1 ? (
                      <button
                        type="button"
                        aria-label={`Quitar a ${name}`}
                        disabled={actions.pending}
                        onClick={() => remove(index)}
                        className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <Trash2Icon aria-hidden className="size-4" />
                      </button>
                    ) : null}
                  </div>
                  {row.error ? (
                    <p role="alert" className="text-sm text-destructive">
                      {row.error}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </fieldset>
      ) : (
        <ul className="space-y-1 text-sm">
          {log.rows.map((row, index) => (
            <li key={index} className="break-words">
              {row.time} · {row.clientName}
            </li>
          ))}
        </ul>
      )}

      {actions ? (
        <ProposalActions
          historical
          pending={actions.pending}
          onConfirm={actions.onConfirm}
          onCancel={actions.onCancel}
        />
      ) : (
        <p className="text-sm">Registro descartado.</p>
      )}
    </div>
  );
}
