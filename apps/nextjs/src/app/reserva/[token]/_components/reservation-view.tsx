import type { ReactNode } from "react";
import Link from "next/link";
import {
  ChatBubbleIcon,
  CheckCircledIcon,
  CrossCircledIcon,
  DrawingPinIcon,
} from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";
import { Card, CardContent } from "@acme/ui/card";

import {
  barberWhatsappUrl,
  bookingWhen,
  mapsUrl,
} from "~/lib/public-booking-links";
import { formatDuration, formatPrice } from "~/lib/service-format";

export interface ReservationData {
  status: string;
  startsAt: Date;
  endsAt: Date;
  clientName: string | null;
  locationName: string | null;
  locationAddress: string | null;
  timezone: string;
  service: { name: string; durationMin: number; price: number } | null;
  professional: { name: string; slug: string; whatsapp: string | null };
  canCancel: boolean;
}

/** The client's own booking: what, when, where, and cancel with an inline confirmation. */
export function ReservationView(props: {
  data: ReservationData;
  confirmingCancel: boolean;
  isCancelling: boolean;
  error?: string;
  onAskCancel: () => void;
  onKeep: () => void;
  onConfirmCancel: () => void;
  /** The day-before reminder control, shown while the booking is upcoming. */
  reminder?: ReactNode;
}) {
  const { data } = props;
  const cancelled = data.status === "cancelled";
  const place = [data.locationName, data.locationAddress]
    .filter(Boolean)
    .join(" · ");
  const map = mapsUrl(data.locationName, data.locationAddress);
  const chat = barberWhatsappUrl(data.professional.whatsapp);

  const headline = cancelled
    ? "Turno cancelado"
    : data.canCancel
      ? "Tu turno está confirmado"
      : "Este turno ya pasó";

  return (
    <div className="space-y-5">
      <div className="space-y-2 text-center">
        {cancelled || !data.canCancel ? (
          <CrossCircledIcon
            className="mx-auto size-10 text-muted-foreground"
            aria-hidden
          />
        ) : (
          <CheckCircledIcon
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
              <DrawingPinIcon aria-hidden />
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

      {data.canCancel && props.reminder}

      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}

      {data.canCancel && !props.confirmingCancel && (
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
        {(cancelled || !data.canCancel) && (
          <Button asChild size="lg" className="w-full">
            <Link href={`/${data.professional.slug}`}>Reservar otro turno</Link>
          </Button>
        )}
        {chat && (
          <Button asChild variant="ghost" className="w-full">
            <a href={chat} target="_blank" rel="noreferrer">
              <ChatBubbleIcon />
              Escribirle a {data.professional.name.split(" ")[0]}
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
