"use client";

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
      <p className="rounded-xl bg-amber-100/60 px-4 py-3 text-sm font-medium">
        {props.summary}
      </p>
      <Field
        label="Tu nombre"
        id="clientName"
        error={errors.clientName?.message}
      >
        <Input
          id="clientName"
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
        className="w-full"
        disabled={props.isPending}
      >
        {props.isPending ? "Reservando…" : "Confirmar turno"}
      </Button>
    </form>
  );
}
