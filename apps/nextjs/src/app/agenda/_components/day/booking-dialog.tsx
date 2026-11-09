"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import type { DayBooking } from "./types";
import { formatRange, reminderMessage, whatsappUrl } from "~/lib/agenda-day";

/** Details of one booking with an inline-confirmed cancel. */
export function BookingDialog(props: {
  booking: DayBooking | null;
  timeZone: string;
  isPending: boolean;
  /** Server error shown inline. */
  error?: string;
  onCancelBooking: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={!!props.booking}
      onOpenChange={(open) => !open && props.onClose()}
    >
      <SheetContent className="gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {props.booking && (
          <Details key={props.booking.id} {...props} booking={props.booking} />
        )}
      </SheetContent>
    </Sheet>
  );
}

const REMINDER_TEXT = {
  none: "No pidió aviso: recordale por WhatsApp",
  on: "Le llega una notificación la noche anterior",
  sent: "Ya le mandamos la notificación",
} as const;

function Details(props: {
  booking: DayBooking;
  timeZone: string;
  isPending: boolean;
  error?: string;
  onCancelBooking: (id: string) => void;
  onClose: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const { booking } = props;
  const isBlock = booking.kind === "block";
  const whatsapp = whatsappUrl(booking.clientPhone);
  const reminder =
    !isBlock && booking.clientName && booking.service
      ? whatsappUrl(
          booking.clientPhone,
          reminderMessage({
            clientName: booking.clientName,
            serviceName: booking.service.name,
            startsAt: booking.startsAt,
            timeZone: props.timeZone,
          }),
        )
      : null;
  const label = isBlock ? "Quitar bloqueo" : "Cancelar turno";

  return (
    <>
      <div className="space-y-1 pr-12 pt-2">
        <SheetTitle>
          {isBlock ? "Bloqueo" : (booking.service?.name ?? "Turno")}
        </SheetTitle>
        <SheetDescription>
          {formatRange(booking.startsAt, booking.endsAt, props.timeZone)}
        </SheetDescription>
      </div>

      <dl className="space-y-2 text-sm">
        {!isBlock && (
          <div>
            <dt className="text-muted-foreground">Cliente</dt>
            <dd className="font-medium">
              {booking.clientName ?? "Sin nombre"}
            </dd>
          </div>
        )}
        {whatsapp && (
          <div>
            <dt className="text-muted-foreground">WhatsApp</dt>
            <dd>
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline"
              >
                {booking.clientPhone}
              </a>
            </dd>
          </div>
        )}
        {!isBlock && booking.reminder && (
          <div>
            <dt className="text-muted-foreground">Recordatorio</dt>
            <dd>{REMINDER_TEXT[booking.reminder]}</dd>
          </div>
        )}
        {booking.note && (
          <div>
            <dt className="text-muted-foreground">Nota</dt>
            <dd>{booking.note}</dd>
          </div>
        )}
      </dl>

      {reminder && !confirming && (
        <Button asChild variant="outline" className="w-full">
          <a href={reminder} target="_blank" rel="noreferrer">
            Recordar por WhatsApp
          </a>
        </Button>
      )}

      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}

      {confirming ? (
        <div className="space-y-3">
          <p className="text-sm font-medium">
            {isBlock ? "¿Quitar este bloqueo?" : "¿Cancelar este turno?"}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              disabled={props.isPending}
              onClick={() => props.onCancelBooking(booking.id)}
            >
              {props.isPending
                ? "Guardando..."
                : isBlock
                  ? "Sí, quitar"
                  : "Sí, cancelar"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(false)}
            >
              No
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={props.onClose}>
            Cerrar
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => setConfirming(true)}
          >
            {label}
          </Button>
        </div>
      )}
    </>
  );
}
