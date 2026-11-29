import type { ReactNode } from "react";
import Link from "next/link";
import {
  CheckIcon,
  ClockIcon,
  MapPinIcon,
  MessageCircleIcon,
} from "lucide-react";

import { Button } from "@acme/ui/button";

import { BookingReminder } from "~/app/_components/booking-reminder";
import { barberWhatsappUrl } from "~/lib/public-booking-links";

const ACTION = "h-14 w-full rounded-xl text-base font-bold";

/** The booking went through: the summary, a WhatsApp nudge and the private link. */
export function Confirmation(props: {
  clientName: string;
  barberName: string;
  barberWhatsapp: string | null;
  serviceName: string;
  when: string;
  place: string | null;
  /** Prefilled text for the barber's WhatsApp. */
  message: string;
  token: string;
  /** The barber's public page, to book again. */
  bookAnotherHref: string;
  pendingDeposit?: boolean;
  deposit?: ReactNode;
}) {
  const chat = props.pendingDeposit
    ? null
    : barberWhatsappUrl(props.barberWhatsapp, props.message);
  const StatusIcon = props.pendingDeposit ? ClockIcon : CheckIcon;

  return (
    <div className="space-y-6 pt-2">
      <div className="space-y-3 text-center">
        <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <StatusIcon aria-hidden className="size-8" />
        </span>
        <h2 className="text-[1.625rem] font-extrabold tracking-tight">
          {props.pendingDeposit
            ? "Seña pendiente"
            : props.clientName
              ? `¡Listo, ${props.clientName}!`
              : "¡Listo!"}
        </h2>
        <p className="text-muted-foreground">
          {props.pendingDeposit
            ? `Tu turno con ${props.barberName} está pendiente de confirmación.`
            : `Tu turno con ${props.barberName} está confirmado.`}
        </p>
      </div>
      <div className="space-y-1 rounded-2xl bg-secondary p-4">
        <p className="font-bold">{props.serviceName}</p>
        <p className="tabular-nums">{props.when}</p>
        {props.place && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPinIcon aria-hidden className="size-4 shrink-0" />
            {props.place}
          </p>
        )}
      </div>
      {props.deposit}
      <BookingReminder token={props.token} deposit={props.pendingDeposit} />
      <div className="space-y-2.5">
        {chat && (
          <Button asChild size="lg" className={ACTION}>
            <a href={chat} target="_blank" rel="noreferrer">
              <MessageCircleIcon />
              Avisale por WhatsApp
            </a>
          </Button>
        )}
        <Button
          asChild
          variant="outline"
          size="lg"
          className={`${ACTION} border-foreground`}
        >
          <Link href={`/reserva/${props.token}`}>Ver o cancelar mi turno</Link>
        </Button>
        <Button
          asChild
          variant="ghost"
          className="h-12 w-full rounded-xl font-semibold"
        >
          <Link href={props.bookAnotherHref}>Reservar otro turno</Link>
        </Button>
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {props.pendingDeposit
          ? "Guardá este link para ver tu reserva"
          : "Guardá el link de “Ver o cancelar mi turno”: es la única forma de verlo o cancelarlo."}
      </p>
    </div>
  );
}
