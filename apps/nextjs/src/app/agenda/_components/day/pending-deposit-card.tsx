"use client";

import { useId, useState } from "react";
import Image from "next/image";

import type { RouterOutputs } from "@acme/api";
import type { DepositRejectionReason } from "@acme/db";
import { DepositRejectionReasonSchema } from "@acme/db";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Label } from "@acme/ui/label";

import {
  lateDepositClientMessage,
  normalizedWhatsappUrl,
} from "~/lib/public-booking-links";
import { formatPrice } from "~/lib/service-format";

const REASONS: Record<DepositRejectionReason, string> = {
  not_received: "No llegó la transferencia",
  wrong_amount: "El monto no coincide",
  unreadable: "No se lee el comprobante",
  other: "Otro motivo",
};

export function PendingDepositCard({
  deposit,
  timeZone,
  now,
  busy,
  onApprove,
  onReject,
  onPayAtVenue,
  onNoShow,
  onResolveLate,
}: {
  deposit: RouterOutputs["deposit"]["pendingDeposits"][number];
  timeZone: string;
  now: Date;
  busy: boolean;
  onApprove: () => void;
  onReject: (reason: DepositRejectionReason) => void;
  onPayAtVenue: () => void;
  onNoShow: () => void;
  onResolveLate: () => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<DepositRejectionReason | "">("");
  const reasonId = useId();
  const receipt = `/api/deposit-proof/${deposit.bookingId}?revision=${deposit.receiptRevision}`;
  // Approving or rejecting needs THIS receipt on screen; a replacement locks it again.
  const [seenRevision, setSeenRevision] = useState<string | null>(null);
  const seen = seenRevision === deposit.receiptRevision;
  const markSeen = () => setSeenRevision(deposit.receiptRevision);
  const lateReason = deposit.lateReason;
  const unresolvedStarted = !lateReason && deposit.startsAt <= now;
  const startsAt = new Intl.DateTimeFormat("es-AR", {
    timeZone,
    hourCycle: "h23",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(deposit.startsAt);
  const greeting = deposit.clientName ? `Hola ${deposit.clientName}` : "Hola";
  const clientChat = lateReason
    ? normalizedWhatsappUrl(
        deposit.clientPhone,
        lateReason === "phone_limit"
          ? `${greeting}, recibí la seña, pero no pude confirmar el turno porque alcanzaste el límite de turnos reservados. ¿Coordinamos la devolución o buscamos otro horario?`
          : lateReason === "started"
            ? `${greeting}, recibí tu comprobante cuando el turno ya había empezado. ¿Coordinamos la devolución o buscamos otro horario?`
            : lateDepositClientMessage(
                deposit.clientName ?? "",
                deposit.startsAt,
                timeZone,
              ),
      )
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {lateReason === "phone_limit"
            ? "Seña tardía: límite de turnos alcanzado"
            : lateReason === "started"
              ? "Seña tardía: el turno ya empezó"
              : lateReason === "taken"
                ? "Seña tardía: lugar tomado"
                : "Nueva seña"}
        </CardTitle>
        <CardDescription>{deposit.clientName ?? "Cliente"}</CardDescription>
        {unresolvedStarted && (
          <Badge variant="secondary">Seña sin confirmar</Badge>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm">
          {deposit.service ?? "Turno"} · {startsAt}
          {deposit.amount !== null && <> · {formatPrice(deposit.amount)}</>}
        </p>
        {deposit.proofIsPdf ? (
          <a
            href={receipt}
            onClick={markSeen}
            onAuxClick={markSeen}
            className="w-fit text-sm underline"
          >
            Descargar comprobante PDF
          </a>
        ) : (
          <a
            href={receipt}
            target="_blank"
            rel="noreferrer"
            aria-label="Ver comprobante ampliado"
            className="w-fit rounded-md focus-visible:outline focus-visible:outline-ring"
          >
            <Image
              unoptimized
              src={receipt}
              alt="Comprobante de seña"
              onLoad={markSeen}
              width={160}
              height={112}
              className="h-28 w-40 rounded-md border object-contain"
            />
          </a>
        )}
        {!lateReason && !seen && (
          <p className="text-sm text-muted-foreground">
            Mirá el comprobante para confirmarlo o rechazarlo.
          </p>
        )}
        {rejecting && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={reasonId}>Motivo del rechazo</Label>
            <select
              id={reasonId}
              value={reason}
              disabled={busy}
              onChange={(event) => {
                const parsed = DepositRejectionReasonSchema.safeParse(
                  event.target.value,
                );
                setReason(parsed.success ? parsed.data : "");
              }}
              className="rounded-md border bg-background p-2 text-sm"
            >
              <option value="">Elegí un motivo</option>
              {DepositRejectionReasonSchema.options.map((value) => (
                <option key={value} value={value}>
                  {REASONS[value]}
                </option>
              ))}
            </select>
          </div>
        )}
      </CardContent>
      <CardFooter className="flex-wrap gap-2">
        {lateReason ? (
          <>
            {clientChat ? (
              <Button asChild variant="outline" size="sm">
                <a href={clientChat} target="_blank" rel="noreferrer">
                  Avisarle por WhatsApp
                </a>
              </Button>
            ) : deposit.clientPhone ? (
              <span className="select-all text-sm">{deposit.clientPhone}</span>
            ) : null}
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={onResolveLate}
            >
              Marcar como resuelto
            </Button>
          </>
        ) : rejecting ? (
          <>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={busy || !seen || reason === ""}
              onClick={() => {
                if (reason) onReject(reason);
              }}
            >
              Confirmar rechazo
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setRejecting(false);
                setReason("");
              }}
            >
              Volver
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              disabled={busy || !seen}
              onClick={onApprove}
            >
              Seña recibida
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={onPayAtVenue}
            >
              Cobrar todo en el local
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || !seen}
              onClick={() => setRejecting(true)}
            >
              Rechazar comprobante
            </Button>
            {unresolvedStarted && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={onNoShow}
              >
                No vino
              </Button>
            )}
          </>
        )}
      </CardFooter>
    </Card>
  );
}
