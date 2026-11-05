import Link from "next/link";
import {
  ChatBubbleIcon,
  CheckCircledIcon,
  DrawingPinIcon,
} from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";
import { Card, CardContent } from "@acme/ui/card";

import { barberWhatsappUrl } from "~/lib/public-booking-links";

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
  onBookAnother: () => void;
}) {
  const chat = barberWhatsappUrl(props.barberWhatsapp, props.message);

  return (
    <div className="space-y-5 text-center">
      <CheckCircledIcon
        className="mx-auto size-12 text-green-600"
        aria-hidden
      />
      <div className="space-y-1">
        <h2 className="text-2xl font-bold">¡Listo, {props.clientName}!</h2>
        <p className="text-muted-foreground">
          Tu turno con {props.barberName} está confirmado.
        </p>
      </div>
      <Card>
        <CardContent className="space-y-1 p-4 text-left">
          <p className="font-semibold">{props.serviceName}</p>
          <p>{props.when}</p>
          {props.place && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <DrawingPinIcon aria-hidden />
              {props.place}
            </p>
          )}
        </CardContent>
      </Card>
      <div className="space-y-2">
        {chat && (
          <Button asChild size="lg" className="w-full">
            <a href={chat} target="_blank" rel="noreferrer">
              <ChatBubbleIcon />
              Avisale por WhatsApp
            </a>
          </Button>
        )}
        <Button asChild variant="outline" size="lg" className="w-full">
          <Link href={`/reserva/${props.token}`}>Ver o cancelar mi turno</Link>
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          onClick={props.onBookAnother}
        >
          Reservar otro turno
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Guardá el link de &ldquo;Ver o cancelar mi turno&rdquo;: es la única
        forma de verlo o cancelarlo.
      </p>
    </div>
  );
}
