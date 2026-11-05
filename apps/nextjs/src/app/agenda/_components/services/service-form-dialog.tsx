"use client";

import type { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { CreateServiceSchema } from "@acme/db";
import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";

import { formatDuration } from "~/lib/service-format";
import { Field } from "../onboarding/field";

const ServiceFormSchema = CreateServiceSchema.pick({
  name: true,
  durationMin: true,
  price: true,
});
export type ServiceFormValues = z.infer<typeof ServiceFormSchema>;

const QUICK_DURATIONS = [30, 45, 60, 90] as const;

/** Create (no `service`) or edit one service. The form remounts on every open. */
export function ServiceFormDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service?: ServiceFormValues & { id: string };
  isPending: boolean;
  onSubmit: (values: ServiceFormValues) => void;
}) {
  const editing = !!props.service;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[100dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Editar servicio" : "Agregar servicio"}
          </DialogTitle>
          <DialogDescription>
            Es lo que tus clientes ven y eligen al reservar.
          </DialogDescription>
        </DialogHeader>
        <ServiceForm
          service={props.service}
          isPending={props.isPending}
          onSubmit={props.onSubmit}
          onCancel={() => props.onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ServiceForm(props: {
  service?: ServiceFormValues;
  isPending: boolean;
  onSubmit: (values: ServiceFormValues) => void;
  onCancel: () => void;
}) {
  const form = useForm<ServiceFormValues>({
    resolver: zodResolver(ServiceFormSchema),
    mode: "onTouched",
    defaultValues: {
      name: props.service?.name ?? "",
      durationMin: props.service?.durationMin ?? 30,
      price: props.service?.price,
    },
  });
  const { errors } = form.formState;
  const duration = form.watch("durationMin");

  return (
    <form
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit((values) => props.onSubmit(values))(event)
      }
      className="space-y-5"
    >
      <Field label="Nombre" id="service-name" error={errors.name?.message}>
        <Input
          id="service-name"
          placeholder="Corte"
          aria-invalid={!!errors.name}
          {...form.register("name")}
        />
      </Field>

      <Field
        label="Duración (minutos)"
        id="service-duration"
        error={errors.durationMin?.message}
      >
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Duraciones comunes"
        >
          {QUICK_DURATIONS.map((minutes) => (
            <Button
              key={minutes}
              type="button"
              size="sm"
              variant={duration === minutes ? "default" : "outline"}
              aria-pressed={duration === minutes}
              onClick={() =>
                form.setValue("durationMin", minutes, {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
            >
              {formatDuration(minutes)}
            </Button>
          ))}
        </div>
        <Input
          id="service-duration"
          type="number"
          inputMode="numeric"
          aria-invalid={!!errors.durationMin}
          {...form.register("durationMin", { valueAsNumber: true })}
        />
      </Field>

      <Field
        label="Precio (pesos)"
        id="service-price"
        error={errors.price?.message}
      >
        <div className="flex h-9 items-center rounded-md border border-input shadow-sm focus-within:ring-1 focus-within:ring-ring">
          <span
            aria-hidden
            className="select-none pl-3 text-sm text-muted-foreground"
          >
            $
          </span>
          <Input
            id="service-price"
            type="number"
            inputMode="numeric"
            placeholder="8000"
            aria-invalid={!!errors.price}
            className="border-0 pl-2 shadow-none focus-visible:ring-0"
            {...form.register("price", { valueAsNumber: true })}
          />
        </div>
      </Field>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={props.isPending}>
          {props.isPending ? "Guardando..." : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
