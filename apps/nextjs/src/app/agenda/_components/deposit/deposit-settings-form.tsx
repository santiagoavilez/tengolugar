"use client";

import type { z } from "zod";
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { DEPOSIT_HOLD_MINUTES, DepositSettingsSchema } from "@acme/db";
import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Card, CardContent } from "@acme/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";

import { Field } from "../onboarding/field";

type DepositSettingsInput = z.input<typeof DepositSettingsSchema>;
export type DepositSettingsValues = z.output<typeof DepositSettingsSchema>;

// Turning deposits on or off changes how every new booking confirms: say so first.
const WARNINGS = {
  on: {
    title: "¿Cobrar seña?",
    body: "Desde ahora tus clientes van a tener que enviar el comprobante de la seña y vos lo vas a revisar a mano. Las reservas ya no se confirman solas.",
    confirm: "Sí, cobrar seña",
  },
  off: {
    title: "¿Dejar de cobrar seña?",
    body: "Desde ahora las reservas nuevas se confirman solas, sin seña. Las que ya están esperando seña siguen igual.",
    confirm: "Sí, dejar de cobrar",
  },
};

/** Ajustes → Seña: the opt-in switch, the terms the client sees and the hold. */
export function DepositSettingsForm(props: {
  defaultValues: DepositSettingsInput;
  isPending: boolean;
  onSubmit: (values: DepositSettingsValues) => void;
}) {
  const form = useForm<DepositSettingsInput, unknown, DepositSettingsValues>({
    resolver: zodResolver(DepositSettingsSchema),
    defaultValues: props.defaultValues,
  });
  const { errors } = form.formState;
  const [confirming, setConfirming] = useState<DepositSettingsValues | null>(
    null,
  );
  const enabled = form.watch("depositMode") === "transfer";
  const holdMinutes = form.watch("holdMinutes");
  const warning =
    confirming &&
    WARNINGS[confirming.depositMode === "transfer" ? "on" : "off"];

  const submit = form.handleSubmit((values) => {
    if (values.depositMode === props.defaultValues.depositMode)
      props.onSubmit(values);
    else setConfirming(values);
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <Card>
        <CardContent className="flex items-start justify-between gap-4 p-4">
          <div className="space-y-1">
            <p id="deposit-enabled-label" className="font-semibold">
              Cobrar seña
            </p>
            <p className="text-sm text-muted-foreground">
              {enabled
                ? "Las reservas quedan pendientes hasta que revises el comprobante."
                : "Las reservas se confirman solas."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-labelledby="deposit-enabled-label"
            onClick={() => {
              // Turning off hides the terms: put back what is saved, so a half-typed
              // value nobody can see neither blocks the save nor gets stored.
              if (enabled)
                for (const field of [
                  "depositAmount",
                  "transferAlias",
                  "holdMinutes",
                ] as const)
                  form.resetField(field);
              form.setValue("depositMode", enabled ? "off" : "transfer", {
                shouldDirty: true,
              });
            }}
            className={cn(
              "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              enabled ? "bg-primary" : "bg-input",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "inline-block size-5 rounded-full bg-background shadow transition-transform",
                enabled ? "translate-x-5" : "translate-x-0.5",
              )}
            />
          </button>
        </CardContent>
      </Card>

      {enabled && (
        <>
          <Field
            label="Monto de la seña en pesos"
            id="depositAmount"
            error={errors.depositAmount?.message}
          >
            <Input
              id="depositAmount"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              aria-invalid={!!errors.depositAmount}
              {...form.register("depositAmount", {
                setValueAs: (value: unknown) =>
                  value === "" || value == null ? null : Number(value),
              })}
            />
          </Field>

          <Field
            label="Alias para transferencias"
            id="transferAlias"
            error={errors.transferAlias?.message}
            hint="Tus clientes transfieren la seña a este alias."
          >
            <Input
              id="transferAlias"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!errors.transferAlias}
              {...form.register("transferAlias")}
            />
          </Field>

          <Field
            label="Tiempo para mandar la seña"
            id="holdMinutes"
            error={errors.holdMinutes?.message}
            hint="Si no llega el comprobante en este tiempo, el lugar se libera solo."
          >
            <select
              id="holdMinutes"
              className="h-11 w-full rounded-md border bg-background px-3"
              {...form.register("holdMinutes", { valueAsNumber: true })}
            >
              {/* An older hold outside today's choices stays visible until changed. */}
              {!DEPOSIT_HOLD_MINUTES.some((m) => m === holdMinutes) && (
                <option value={holdMinutes} disabled>
                  {holdMinutes} minutos (actual)
                </option>
              )}
              {DEPOSIT_HOLD_MINUTES.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutos
                </option>
              ))}
            </select>
          </Field>
        </>
      )}

      <Button type="submit" className="w-full" disabled={props.isPending}>
        {props.isPending ? "Guardando…" : "Guardar"}
      </Button>

      <Dialog
        open={!!confirming}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{warning?.title}</DialogTitle>
          <DialogDescription>{warning?.body}</DialogDescription>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (confirming) props.onSubmit(confirming);
                setConfirming(null);
              }}
            >
              {warning?.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
