"use client";

import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { PublicCreateBookingSchema } from "@acme/db";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

import { Field } from "~/app/agenda/_components/onboarding/field";

// Same rules as the server: the name and the WhatsApp (normalized on parse).
const ClientSchema = PublicCreateBookingSchema.pick({
  clientName: true,
  clientPhone: true,
});
type ClientInput = typeof ClientSchema._input;

// 16px text: smaller makes iOS Safari zoom in on focus.
const INPUT = "h-12 rounded-xl px-4 text-base";
export type ClientValues = typeof ClientSchema._output;

/** Step 4: who is booking. The summary above it says what is being booked. */
export function ClientForm(props: {
  summary: string;
  onSubmit: (values: ClientValues) => void;
  isPending: boolean;
  /** Server refusal (slot taken, too many bookings...), shown as is. */
  error?: string;
}) {
  const form = useForm<ClientInput, unknown, ClientValues>({
    resolver: zodResolver(ClientSchema),
    mode: "onTouched",
    defaultValues: { clientName: "", clientPhone: "" },
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(props.onSubmit)(event)}
      className="space-y-4"
    >
      <p className="rounded-2xl bg-secondary px-4 py-3 text-sm font-semibold">
        {props.summary}
      </p>
      <Field
        label="Tu nombre"
        id="clientName"
        error={errors.clientName?.message}
      >
        <Input
          id="clientName"
          className={INPUT}
          autoComplete="name"
          aria-invalid={!!errors.clientName}
          {...form.register("clientName")}
        />
      </Field>
      <Field
        label="Tu WhatsApp"
        id="clientPhone"
        hint="Sin 0 y sin 15, por ejemplo 2984 123456."
        error={errors.clientPhone?.message}
      >
        <Input
          id="clientPhone"
          className={INPUT}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          aria-invalid={!!errors.clientPhone}
          {...form.register("clientPhone")}
        />
      </Field>
      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}
      <Button
        type="submit"
        size="lg"
        className="h-14 w-full rounded-xl text-base font-bold"
        disabled={props.isPending}
      >
        {props.isPending ? "Reservando…" : "Confirmar turno"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Al reservar aceptás los{" "}
        <Link
          href="/terminos"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Términos
        </Link>{" "}
        y la{" "}
        <Link
          href="/privacidad"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Política de Privacidad
        </Link>
        .
      </p>
    </form>
  );
}
