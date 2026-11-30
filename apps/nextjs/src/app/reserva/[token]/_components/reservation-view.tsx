import type { ReactNode } from "react";
import Link from "next/link";
import {
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  MapPinIcon,
  MessageCircleIcon,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import { Card, CardContent } from "@acme/ui/card";

import { DepositExpiryMessage } from "~/app/_components/deposit-expiry-message";
import {
  barberWhatsappUrl,
  bookingWhen,
  mapsUrl,
  normalizedWhatsappUrl,
} from "~/lib/public-booking-links";
import { formatDuration, formatPrice } from "~/lib/service-format";

export interface ReservationData {
  status: string;
  depositExpired?: boolean;
  depositRejected?: boolean;
  startsAt: Date;
  endsAt: Date;
  clientName: string | null;
  locationName: string | null;
  locationAddress: string | null;
  timezone: string;
  service: { name: string; durationMin: number; price: number } | null;
  professional: { name: string; slug: string; whatsapp: string | null };
  /** Active and not started yet: the booking still happens. */
  isUpcoming: boolean;
  /** Upcoming and outside the barber's cancellation window. */
  canCancel: boolean;
  canReschedule: boolean;
  /** Hours before the start when cancel/reschedule close; 0 = until it starts. */
  cancellationWindowHours: number;
}

/** The client's own booking: what, when, where, and cancel or reschedule. */
export function ReservationView(props: {
  data: ReservationData;
  lateOutcome?: "reactivated" | "taken" | "follow_up";
  lateUploadClosed?: boolean;
  confirmingCancel: boolean;
  isCancelling: boolean;
  error?: string;
  onAskCancel: () => void;
  onKeep: () => void;
  onConfirmCancel: () => void;
  /** The day-before reminder control, shown while the booking is upcoming. */
  reminder?: ReactNode;
  deposit?: ReactNode;
  onAskReschedule: () => void;
  /** The day/time picker, shown instead of the actions while rescheduling. */
  rescheduler?: ReactNode;
}) {
  const { data } = props;
  const cancelled = data.status === "cancelled";
  const pendingDeposit = data.status === "pending_deposit";
  const place = [data.locationName, data.locationAddress]
    .filter(Boolean)
    .join(" · ");
  const map = mapsUrl(data.locationName, data.locationAddress);
  const contactBusiness =
    props.lateOutcome === "taken" ||
    props.lateOutcome === "follow_up" ||
    data.depositRejected;
  const chat = contactBusiness
    ? normalizedWhatsappUrl(data.professional.whatsapp)
    : barberWhatsappUrl(data.professional.whatsapp);
  const firstName = data.professional.name.split(" ")[0];
  const windowHours = data.cancellationWindowHours;

  const headline = data.depositRejected
    ? "Comprobante rechazado"
    : data.depositExpired
      ? "La seña venció"
      : cancelled
        ? "Turno cancelado"
        : pendingDeposit
          ? "Seña pendiente"
          : data.isUpcoming
            ? "Tu turno está confirmado"
            : "Este turno ya pasó";

  return (
    <div className="space-y-5">
      <div className="space-y-2 text-center">
        {cancelled || !data.isUpcoming ? (
          <CircleXIcon
            className="mx-auto size-10 text-muted-foreground"
            aria-hidden
          />
        ) : pendingDeposit ? (
          <ClockIcon className="mx-auto size-10 text-primary" aria-hidden />
        ) : (
          <CircleCheckIcon
            className="mx-auto size-10 text-green-600"
            aria-hidden
          />
        )}
        <h1 className="text-2xl font-bold">{headline}</h1>
        <p className="text-muted-foreground">con {data.professional.name}</p>
      </div>

      <Card>
        <CardContent className="space-y-1 p-4">
          {data.service && (
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{data.service.name}</span>
              <span className="text-sm text-muted-foreground">
                {formatDuration(data.service.durationMin)} ·{" "}
                {formatPrice(data.service.price)}
              </span>
            </p>
          )}
          <p className={cancelled ? "line-through" : undefined}>
            {bookingWhen(data.startsAt, data.endsAt, data.timezone)}
          </p>
          {place && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPinIcon aria-hidden className="size-4 shrink-0" />
              {map ? (
                <a
                  href={map}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  {place}
                </a>
              ) : (
                place
              )}
            </p>
          )}
        </CardContent>
      </Card>

      {data.depositExpired &&
        !props.lateOutcome &&
        (props.lateUploadClosed ? (
          <p role="status">El turno ya empezó y no admite comprobantes.</p>
        ) : (
          <DepositExpiryMessage />
        ))}
      {data.depositRejected && (
        <p>No pudimos validar tu seña. El turno ya no está reservado.</p>
      )}
      {props.deposit}
      {data.isUpcoming && props.reminder}
      {data.isUpcoming && pendingDeposit && (
        <p className="text-center text-sm text-muted-foreground">
          Guardá este link para ver tu reserva
        </p>
      )}

      {data.isUpcoming && windowHours > 0 && (
        <p className="text-sm text-muted-foreground">
          Podés cancelar o reprogramar hasta {windowHours} h antes del turno.
          {!data.canCancel &&
            ` Ya pasó ese plazo: si no podés ir, escribile a ${firstName}.`}
        </p>
      )}

      {props.rescheduler}

      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}

      {data.canReschedule && !props.rescheduler && !props.confirmingCancel && (
        <Button size="lg" className="w-full" onClick={props.onAskReschedule}>
          Reprogramar
        </Button>
      )}
      {data.canCancel && !props.rescheduler && !props.confirmingCancel && (
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={props.onAskCancel}
        >
          Cancelar turno
        </Button>
      )}
      {data.canCancel && props.confirmingCancel && (
        <div
          role="group"
          aria-label="Confirmar cancelación"
          className="space-y-3 rounded-xl border border-destructive/40 p-4"
        >
          <p className="font-medium">¿Seguro que querés cancelar el turno?</p>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              className="flex-1"
              disabled={props.isCancelling}
              onClick={props.onConfirmCancel}
            >
              {props.isCancelling ? "Cancelando…" : "Sí, cancelar"}
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              disabled={props.isCancelling}
              onClick={props.onKeep}
            >
              No, mantenerlo
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {(cancelled || !data.isUpcoming) && (
          <Button asChild size="lg" className="w-full">
            <Link href={`/${data.professional.slug}`}>Reservar otro turno</Link>
          </Button>
        )}
        {chat && (
          <Button asChild variant="ghost" className="w-full">
            <a href={chat} target="_blank" rel="noreferrer">
              <MessageCircleIcon />
              {contactBusiness
                ? "Escribir por WhatsApp"
                : `Escribirle a ${firstName ?? ""}`}
            </a>
          </Button>
        )}
        {!chat && contactBusiness && data.professional.whatsapp && (
          <p className="select-all text-sm">{data.professional.whatsapp}</p>
        )}
      </div>
    </div>
  );
}
