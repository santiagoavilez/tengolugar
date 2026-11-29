"use client";

import { useId, useState } from "react";
import Image from "next/image";

import type { RouterOutputs } from "@acme/api";
import type { DepositRejectionReason } from "@acme/db";
import { DepositRejectionReasonSchema } from "@acme/db";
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
  busy,
  onApprove,
  onReject,
}: {
  deposit: RouterOutputs["deposit"]["pendingDeposits"][number];
  timeZone: string;
  busy: boolean;
  onApprove: () => void;
  onReject: (reason: DepositRejectionReason) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<DepositRejectionReason | "">("");
  const reasonId = useId();
  const receipt = `/api/deposit-proof/${deposit.bookingId}`;
  const startsAt = new Intl.DateTimeFormat("es-AR", {
    timeZone,
    hourCycle: "h23",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(deposit.startsAt);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nueva seña</CardTitle>
        <CardDescription>{deposit.clientName ?? "Cliente"}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm">
          {deposit.service ?? "Turno"} · {startsAt}
          {deposit.amount !== null && <> · {formatPrice(deposit.amount)}</>}
        </p>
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
            width={160}
            height={112}
            className="h-28 w-40 rounded-md border object-contain"
          />
        </a>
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
        {rejecting ? (
          <>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={busy || reason === ""}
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
            <Button type="button" size="sm" disabled={busy} onClick={onApprove}>
              Aprobar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setRejecting(true)}
            >
              Rechazar
            </Button>
          </>
        )}
      </CardFooter>
    </Card>
  );
}
