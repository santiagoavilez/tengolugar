import type { RouterOutputs } from "@acme/api";
import type { PaidPlan } from "@acme/db/access-rules";
import { PLAN_LABELS } from "@acme/db/access-rules";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

export type AdminAccount = RouterOutputs["admin"]["accounts"][number];

// Access is sold in Argentina: every date reads in its zone.
const TIME_ZONE = "America/Argentina/Buenos_Aires";
const shortDate = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: TIME_ZONE,
});
// `en-CA` formats as YYYY-MM-DD, the value of an <input type="date">.
const inputDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const usdAmount = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
// A copilot call costs a fraction of a cent.
const copilotUsd = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

const STATUS = { trial: "Prueba", active: "Activo", suspended: "Suspendido" };
const STATE = {
  ok: "al día",
  expiring: "por vencer",
  grace: "en gracia",
  free: "en Free",
  expired: "vencido",
} satisfies Record<AdminAccount["state"], string>;

const statusLabel = (row: AdminAccount) =>
  row.accessStatus === "suspended"
    ? STATUS.suspended
    : `${STATUS[row.accessStatus]} · ${STATE[row.state]}`;

/** "Vence el 1/4" means access through that whole day in Buenos Aires (UTC-3, no DST). */
const endOfDay = (yyyyMmDd: string) => new Date(`${yyyyMmDd}T23:59:59-03:00`);

/** Every paying account and its hand-set access. Presentational: data and actions come in props. */
export function AccountsTable(props: {
  rows: AdminAccount[];
  pending: boolean;
  onExtend: (accountId: string) => void;
  onSuspend: (accountId: string) => void;
  onReactivate: (accountId: string) => void;
  onSetUntil: (accountId: string, accessUntil: Date) => void;
  onSetPlan: (accountId: string, plan: PaidPlan) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] text-left text-sm">
        <thead className="border-b text-xs text-muted-foreground">
          <tr>
            <th className="p-2">Nombre</th>
            <th className="p-2">Contacto</th>
            <th className="p-2">Alta</th>
            <th className="p-2">Estado</th>
            <th className="p-2">Plan</th>
            <th className="p-2">Vence</th>
            <th className="p-2">Días</th>
            <th className="p-2">Turnos 7 d</th>
            <th className="p-2">Por link</th>
            <th className="p-2">WhatsApp (mes)</th>
            <th className="p-2">Copiloto (mes)</th>
            <th className="p-2">Última actividad</th>
            <th className="p-2">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row) => (
            <tr key={row.id} className="border-b align-top">
              <td className="p-2">
                <div className="font-semibold">{row.name}</div>
                {row.slug && (
                  <a
                    href={`/${row.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-muted-foreground underline"
                  >
                    /{row.slug}
                  </a>
                )}
              </td>
              <td className="p-2">
                {row.email && <div>{row.email}</div>}
                {row.whatsapp && (
                  <a
                    href={`https://wa.me/${row.whatsapp}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {row.whatsapp}
                  </a>
                )}
              </td>
              <td className="p-2">{shortDate.format(row.createdAt)}</td>
              <td className="p-2">{statusLabel(row)}</td>
              <td className="space-y-1 p-2">
                {/* In use now (trial = Pro, lapsed = Free); the select is what they pay for. */}
                <div>En uso: {PLAN_LABELS[row.effectivePlan]}</div>
                <select
                  aria-label={`Plan pago (${row.name})`}
                  value={row.plan}
                  disabled={props.pending}
                  onChange={(event) =>
                    props.onSetPlan(row.id, event.target.value as PaidPlan)
                  }
                  className="rounded border bg-background p-1 text-xs"
                >
                  <option value="basico">{PLAN_LABELS.basico}</option>
                  <option value="pro">{PLAN_LABELS.pro}</option>
                </select>
              </td>
              <td className="p-2">{shortDate.format(row.accessUntil)}</td>
              <td className="p-2">{row.daysLeft}</td>
              <td className="p-2">{row.bookings7d}</td>
              <td className="p-2">{row.linkBookings7d}</td>
              <td className="whitespace-nowrap p-2">
                {row.whatsappThisMonth ? (
                  <>
                    {row.whatsappThisMonth.messages} · US${" "}
                    {usdAmount.format(row.whatsappThisMonth.estimatedUsd)}
                  </>
                ) : (
                  "—"
                )}
              </td>
              <td className="whitespace-nowrap p-2">
                {row.copilotThisMonth
                  ? `${row.copilotThisMonth.calls} ${row.copilotThisMonth.calls === 1 ? "consulta" : "consultas"} · ${row.copilotThisMonth.unresolved} sin resolver · ${row.copilotThisMonth.discarded} de ${row.copilotThisMonth.cards} propuestas descartadas · ${row.copilotThisMonth.tokens} tokens · US$ ${copilotUsd.format(row.copilotThisMonth.costUsd)}`
                  : "—"}
              </td>
              <td className="p-2">
                {row.lastActiveAt
                  ? shortDate.format(row.lastActiveAt)
                  : "Sin datos"}
              </td>
              <td className="space-y-2 p-2">
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={props.pending}
                    onClick={() => props.onExtend(row.id)}
                  >
                    +30 días
                  </Button>
                  {row.accessStatus === "suspended" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={props.pending}
                      onClick={() => props.onReactivate(row.id)}
                    >
                      Reactivar
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={props.pending}
                      onClick={() => props.onSuspend(row.id)}
                    >
                      Suspender
                    </Button>
                  )}
                </div>
                <form
                  // Remount when the date changes, so the uncontrolled field never
                  // keeps (and saves back) the date from before a refresh.
                  key={row.accessUntil.toISOString()}
                  className="flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = new FormData(event.currentTarget).get(
                      "accessUntil",
                    );
                    if (typeof value === "string" && value)
                      props.onSetUntil(row.id, endOfDay(value));
                  }}
                >
                  <Input
                    type="date"
                    name="accessUntil"
                    aria-label={`Vence el (${row.name})`}
                    defaultValue={inputDate.format(row.accessUntil)}
                    className="h-8 w-36"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="ghost"
                    disabled={props.pending}
                  >
                    Guardar fecha
                  </Button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
