"use client";

import { useId, useState } from "react";

import {
  CANCELLATION_REASON_MAX_LENGTH,
  CancellationReasonSchema,
} from "@acme/db";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import type { DayBooking, DayReminder } from "./types";
import {
  cancellationWhatsappUrl,
  formatRange,
  reminderMessage,
  whatsappUrl,
} from "~/lib/agenda-day";
import { longDate, timeOf, todayIn } from "~/lib/schedule-exceptions";

export type Attendance = "completed" | "no_show";

interface DialogProps {
  booking: DayBooking | null;
  timeZone: string;
  now: Date;
  /** The barber's name, signed in the WhatsApp reminder. */
  professionalName: string;
  bookingLink?: string;
  cancellation?: { noticeSent: boolean; reason?: string };
  isPending: boolean;
  isMarking: boolean;
  /** Server error shown inline. */
  error?: string;
  onCancelBooking: (id: string, reason?: string) => void;
  onMarkAttendance: (id: string, status: Attendance) => void;
  /** The barber opened the WhatsApp reminder: record it as sent. */
  onRemind: (id: string) => void;
  onClose: () => void;
}

/** Details of one booking: attendance once started, and an inline-confirmed cancel. */
export function BookingDialog(props: DialogProps) {
  return (
    <Sheet
      open={!!props.booking}
      onOpenChange={(open) => !open && props.onClose()}
    >
      <SheetContent className="gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {props.booking &&
          (props.cancellation ? (
            <CancellationResult
              {...props}
              booking={props.booking}
              cancellation={props.cancellation}
            />
          ) : (
            <Details
              key={props.booking.id}
              {...props}
              booking={props.booking}
            />
          ))}
      </SheetContent>
    </Sheet>
  );
}

function CancellationResult({
  booking,
  cancellation,
  professionalName,
  bookingLink,
  timeZone,
  onClose,
}: DialogProps & {
  booking: DayBooking;
  cancellation: NonNullable<DialogProps["cancellation"]>;
}) {
  const draft = cancellation.noticeSent
    ? null
    : cancellationWhatsappUrl({
        phone: booking.clientPhone,
        clientName: booking.clientName,
        startsAt: booking.startsAt,
        professionalName,
        timeZone,
        reason: cancellation.reason,
        bookingLink,
      });
  return (
    <>
      <div className="flex flex-col gap-1 pr-12 pt-2">
        <SheetTitle>Turno cancelado</SheetTitle>
        <SheetDescription role="status">
          {cancellation.noticeSent
            ? "Le avisamos al cliente por WhatsApp."
            : "El horario quedó libre."}
        </SheetDescription>
      </div>
      {draft && (
        <Button asChild variant="outline" className="w-full">
          <a href={draft} target="_blank" rel="noreferrer">
            Avisar por WhatsApp
          </a>
        </Button>
      )}
      <Button type="button" variant="outline" onClick={onClose}>
        Volver a la agenda
      </Button>
    </>
  );
}

const ATTENDANCE_TEXT = { completed: "Vino", no_show: "No vino" } as const;

const REMINDER_TEXT = {
  push: "Pendiente: le llega una notificación el día anterior",
  pending: "Pendiente: recordale por WhatsApp",
  short_lead: "No aplica: reservado con menos de 48 h",
} as const;

const reminderText = (reminder: DayReminder, timeZone: string) =>
  reminder.state === "sent"
    ? `Enviado por ${reminder.channel === "push" ? "push" : "WhatsApp"} el ${longDate(todayIn(reminder.sentAt, timeZone))} a las ${timeOf(reminder.sentAt, timeZone)}`
    : REMINDER_TEXT[reminder.state];

function Details(props: DialogProps & { booking: DayBooking }) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();
  const reasonId = useId();
  const reasonErrorId = `${reasonId}-error`;
  const { booking } = props;
  const isBlock = booking.kind === "block";
  const whatsapp = whatsappUrl(booking.clientPhone);
  const reminder =
    !isBlock && booking.service && booking.reminder?.state !== "sent"
      ? whatsappUrl(
          booking.clientPhone,
          reminderMessage({
            clientName: booking.clientName,
            serviceName: booking.service.name,
            professionalName: props.professionalName,
            startsAt: booking.startsAt,
            timeZone: props.timeZone,
            now: props.now,
          }),
        )
      : null;
  const label = isBlock ? "Quitar bloqueo" : "Cancelar turno";
  const marked: Attendance | null =
    booking.status === "completed" || booking.status === "no_show"
      ? booking.status
      : null;
  // Same rule as the server: a started appointment, not cancelled nor an unpaid hold.
  const canMark =
    !isBlock &&
    booking.startsAt <= props.now &&
    (booking.status === "confirmed" || marked !== null);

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
            <dd>{reminderText(booking.reminder, props.timeZone)}</dd>
          </div>
        )}
        {booking.note && (
          <div>
            <dt className="text-muted-foreground">Nota</dt>
            <dd>{booking.note}</dd>
          </div>
        )}
      </dl>

      {canMark && !confirming && (
        <div className="space-y-2">
          {/* div, not p: Badge renders a div. */}
          <div className="flex items-center gap-2 text-sm font-medium">
            Asistencia
            {marked ? (
              <Badge
                variant={marked === "no_show" ? "destructive" : "secondary"}
              >
                {ATTENDANCE_TEXT[marked]}
              </Badge>
            ) : (
              <span className="font-normal text-muted-foreground">
                Sin marcar
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["completed", "no_show"] as const).map((status) => (
              <Button
                key={status}
                type="button"
                variant={marked === status ? "default" : "outline"}
                aria-pressed={marked === status}
                disabled={props.isMarking || marked === status}
                onClick={() => props.onMarkAttendance(booking.id, status)}
              >
                {ATTENDANCE_TEXT[status]}
              </Button>
            ))}
          </div>
        </div>
      )}

      {reminder && !confirming && !marked && (
        <Button asChild variant="outline" className="w-full">
          <a
            href={reminder}
            target="_blank"
            rel="noreferrer"
            // A client with push keeps it: a WhatsApp from here is an extra
            // message, never recorded (that would cancel tomorrow's push).
            onClick={() =>
              booking.reminder?.state !== "push" && props.onRemind(booking.id)
            }
          >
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
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">
            {isBlock ? "¿Quitar este bloqueo?" : "¿Cancelar este turno?"}
          </p>
          {!isBlock && (
            <div className="flex flex-col gap-1">
              <label htmlFor={reasonId} className="text-sm font-medium">
                Motivo (opcional)
              </label>
              <Input
                id={reasonId}
                value={reason}
                maxLength={CANCELLATION_REASON_MAX_LENGTH}
                disabled={props.isPending}
                aria-invalid={Boolean(reasonError)}
                aria-describedby={reasonError ? reasonErrorId : undefined}
                onChange={(event) => {
                  setReason(event.target.value);
                  setReasonError(undefined);
                }}
              />
              {reasonError && (
                <p
                  id={reasonErrorId}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {reasonError}
                </p>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              disabled={props.isPending}
              onClick={() => {
                const result = CancellationReasonSchema.safeParse(reason);
                if (!result.success) {
                  setReasonError(result.error.issues[0]?.message);
                  return;
                }
                props.onCancelBooking(booking.id, result.data);
              }}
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
              disabled={props.isPending}
              onClick={() => {
                setReason("");
                setReasonError(undefined);
                setConfirming(false);
              }}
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
          {!marked && (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirming(true)}
            >
              {label}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
