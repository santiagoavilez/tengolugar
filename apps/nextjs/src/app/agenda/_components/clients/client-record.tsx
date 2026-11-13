"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";
import { Label } from "@acme/ui/label";
import { Textarea } from "@acme/ui/textarea";

import { whatsappUrl } from "~/lib/agenda-day";
import { longDate, timeOf, todayIn } from "~/lib/schedule-exceptions";
import { formatPrice } from "~/lib/service-format";

interface ClientRecordValue {
  timezone: string;
  client: { name: string; phone: string | null } | null;
  note: string;
  visits: {
    id: string;
    startsAt: Date;
    serviceName: string | null;
    status: string;
    price: number | null;
  }[];
}

/** Editing state is local; persistence belongs to the container. */
export function ClientRecord(props: {
  record: ClientRecordValue;
  /** A confirmed visit that already started is "Sin marcar", not "Próximo". */
  now: Date;
  isSaving: boolean;
  error?: string;
  onSave: (note: string) => void;
}) {
  const [note, setNote] = useState(props.record.note);
  const url = whatsappUrl(props.record.client?.phone);
  return (
    <div className="flex flex-col gap-5 text-sm">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          WhatsApp: {props.record.client?.phone}
        </a>
      ) : (
        <p className="text-muted-foreground">
          {props.record.client?.phone ?? "Sin número"}
        </p>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSave(note);
        }}
      >
        <Label htmlFor="client-note">Nota del cliente</Label>
        <Textarea
          id="client-note"
          value={note}
          maxLength={1000}
          disabled={props.isSaving}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Cómo le gusta el corte…"
        />
        <p className="text-xs text-muted-foreground">{note.length}/1000</p>
        {props.error && (
          <p role="alert" className="text-destructive">
            {props.error}
          </p>
        )}
        <Button type="submit" disabled={props.isSaving}>
          {props.isSaving ? "Guardando…" : "Guardar nota"}
        </Button>
      </form>
      <section
        aria-labelledby="client-history-title"
        className="flex flex-col gap-2"
      >
        <h2 id="client-history-title" className="font-semibold">
          Historial de visitas
        </h2>
        {props.record.visits.length === 0 ? (
          <p className="text-muted-foreground">Todavía no hay visitas</p>
        ) : (
          <ul className="divide-y">
            {props.record.visits.map((visit) => (
              <li key={visit.id} className="flex flex-col gap-1 py-3">
                <p>
                  {longDate(todayIn(visit.startsAt, props.record.timezone))} ·{" "}
                  {timeOf(visit.startsAt, props.record.timezone)}
                </p>
                <p>
                  {visit.serviceName ?? "Servicio no disponible"} ·{" "}
                  {formatPrice(visit.price ?? 0)}
                </p>
                <p>
                  {visit.status === "completed"
                    ? "Vino"
                    : visit.status === "no_show"
                      ? "No vino"
                      : visit.status === "cancelled"
                        ? "Cancelado"
                        : visit.status === "pending_deposit"
                          ? "Seña pendiente"
                          : visit.startsAt <= props.now
                            ? "Sin marcar"
                            : "Próximo"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
