"use client";

import type { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import {
  CreateServiceSchema,
  SERVICE_MAX_DURATION_MIN,
  SERVICE_MAX_PRICE,
} from "@acme/db";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import { formatDuration, formatPrice } from "~/lib/service-format";
import { Field } from "../onboarding/field";
import { Chips } from "./chips";
import { Stepper } from "./stepper";

const ServiceFormSchema = CreateServiceSchema.pick({
  name: true,
  durationMin: true,
  price: true,
});
export type ServiceFormValues = z.infer<typeof ServiceFormSchema>;

// Chips and steppers are the easy path; exact values can still be typed, and the
// schema caps them (8 h, $1.000.000) here and on the server.
const QUICK_DURATIONS = [30, 45, 60, 90];
const DURATION_STEP = 15;
const SUGGESTED_PRICES = [5000, 8000, 10000, 12000, 15000, 20000];
const PRICE_STEP = 500;

/** Next multiple of `step` above `value` (an off-grid value snaps to the grid), capped at `max`. */
const stepUp = (value: number, step: number, max: number) =>
  Math.min(max, Math.floor(value / step) * step + step);
/** Previous multiple of `step` below `value`, never under `min`; an over-cap value starts from the cap. */
const stepDown = (value: number, step: number, min: number, max: number) =>
  Math.max(min, Math.ceil(Math.min(value, max + step) / step) * step - step);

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
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent className="gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="space-y-1 pr-12 pt-2">
          <SheetTitle>
            {editing ? "Editar servicio" : "Agregar servicio"}
          </SheetTitle>
          <SheetDescription>
            Es lo que tus clientes ven y eligen al reservar.
          </SheetDescription>
        </div>
        <ServiceForm
          service={props.service}
          isPending={props.isPending}
          onSubmit={props.onSubmit}
          onCancel={() => props.onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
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
  const price = form.watch("price") as number | undefined;
  // Steps start from 0 while a field is empty or being retyped (NaN).
  const durationOr0 = Number.isFinite(duration) ? duration : 0;
  const priceOr0 = price !== undefined && Number.isFinite(price) ? price : 0;
  const set = (field: "durationMin" | "price", value: number) =>
    form.setValue(field, value, { shouldValidate: true, shouldDirty: true });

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
          placeholder="Manicura"
          aria-invalid={!!errors.name}
          {...form.register("name")}
        />
      </Field>

      <Field
        label="Duración"
        id="service-duration"
        error={errors.durationMin?.message}
        hint={
          Number.isFinite(duration) && duration > 0
            ? formatDuration(duration)
            : undefined
        }
      >
        <Chips
          label="Duraciones comunes"
          values={QUICK_DURATIONS}
          selected={duration}
          format={formatDuration}
          onPick={(minutes) => set("durationMin", minutes)}
        />
        <Stepper
          id="service-duration"
          value={duration}
          placeholder="Minutos"
          invalid={!!errors.durationMin}
          lessLabel="Restar 15 minutos"
          moreLabel="Sumar 15 minutos"
          canLess={durationOr0 > DURATION_STEP}
          canMore={durationOr0 < SERVICE_MAX_DURATION_MIN}
          onChange={(minutes) => set("durationMin", minutes)}
          onLess={() =>
            set(
              "durationMin",
              stepDown(
                durationOr0,
                DURATION_STEP,
                DURATION_STEP,
                SERVICE_MAX_DURATION_MIN,
              ),
            )
          }
          onMore={() =>
            set(
              "durationMin",
              stepUp(durationOr0, DURATION_STEP, SERVICE_MAX_DURATION_MIN),
            )
          }
        />
      </Field>

      <Field label="Precio" id="service-price" error={errors.price?.message}>
        <Chips
          label="Precios sugeridos"
          values={SUGGESTED_PRICES}
          selected={price}
          format={formatPrice}
          onPick={(pesos) => set("price", pesos)}
        />
        <Stepper
          id="service-price"
          value={price}
          placeholder="Pesos"
          invalid={!!errors.price}
          lessLabel="Restar $500"
          moreLabel="Sumar $500"
          canLess={priceOr0 > 0}
          canMore={priceOr0 < SERVICE_MAX_PRICE}
          onChange={(pesos) => set("price", pesos)}
          onLess={() =>
            set("price", stepDown(priceOr0, PRICE_STEP, 0, SERVICE_MAX_PRICE))
          }
          onMore={() =>
            set("price", stepUp(priceOr0, PRICE_STEP, SERVICE_MAX_PRICE))
          }
        />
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
