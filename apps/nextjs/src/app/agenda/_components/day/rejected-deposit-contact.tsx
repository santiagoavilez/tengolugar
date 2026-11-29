import type { RouterOutputs } from "@acme/api";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";

import {
  normalizedWhatsappUrl,
  rejectedDepositClientMessage,
} from "~/lib/public-booking-links";

export function RejectedDepositContact({
  deposit,
  timeZone,
  publicLink,
  onDismiss,
}: {
  deposit: RouterOutputs["deposit"]["pendingDeposits"][number];
  timeZone: string;
  publicLink: string | null;
  onDismiss: () => void;
}) {
  const chat = publicLink
    ? normalizedWhatsappUrl(
        deposit.clientPhone,
        rejectedDepositClientMessage(
          deposit.clientName ?? "",
          deposit.startsAt,
          timeZone,
          publicLink,
        ),
      )
    : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Comprobante rechazado</CardTitle>
        <CardDescription>{deposit.clientName ?? "Cliente"}</CardDescription>
      </CardHeader>
      <CardFooter className="flex-wrap gap-2">
        {chat ? (
          <Button asChild size="sm" variant="outline">
            <a href={chat} target="_blank" rel="noreferrer">
              Avisarle por WhatsApp
            </a>
          </Button>
        ) : deposit.clientPhone ? (
          <span className="select-all text-sm">{deposit.clientPhone}</span>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
          Cerrar
        </Button>
      </CardFooter>
    </Card>
  );
}
