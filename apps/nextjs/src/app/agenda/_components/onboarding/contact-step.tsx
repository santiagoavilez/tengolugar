import { Input } from "@acme/ui/input";

import type { StepProps } from "./types";
import { Field } from "./field";

export function ContactStep({ form }: StepProps) {
  const { errors } = form.formState;

  return (
    <div className="space-y-6">
      <Field
        label="WhatsApp"
        id="whatsapp"
        error={errors.whatsapp?.message}
        hint="Sin el 0 y sin el 15. Por ejemplo 2984 123456."
      >
        <Input
          id="whatsapp"
          type="tel"
          inputMode="tel"
          placeholder="2984 123456"
          autoComplete="tel"
          aria-invalid={!!errors.whatsapp}
          {...form.register("whatsapp")}
        />
      </Field>

      <Field
        label="Dirección donde atendés"
        id="locationAddress"
        error={errors.locationAddress?.message}
      >
        <Input
          id="locationAddress"
          placeholder="Roca 123, Neuquén"
          autoComplete="street-address"
          aria-invalid={!!errors.locationAddress}
          {...form.register("locationAddress")}
        />
      </Field>

      <Field
        label="Nombre del local (opcional)"
        id="locationName"
        error={errors.locationName?.message}
        hint="Si atendés en tu casa, dejalo vacío."
      >
        <Input
          id="locationName"
          placeholder="Barbería Centro"
          {...form.register("locationName")}
        />
      </Field>
    </div>
  );
}
