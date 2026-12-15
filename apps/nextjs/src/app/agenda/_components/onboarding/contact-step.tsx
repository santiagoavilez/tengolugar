import { Input } from "@acme/ui/input";

import type { StepProps } from "./types";
import { SignupPhoneVerification } from "~/components/signup-phone-verification";
import { LocalityFields } from "../locality-fields";
import { Field } from "./field";

export function ContactStep({ form, phoneVerification }: StepProps) {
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

      {phoneVerification?.required && !phoneVerification.proof && (
        <SignupPhoneVerification
          key={phoneVerification.phone}
          phone={phoneVerification.phone}
          port={phoneVerification.port}
          onVerified={phoneVerification.onVerified}
        />
      )}
      {phoneVerification?.proof && <p role="status">WhatsApp verificado</p>}
      {phoneVerification?.proof?.trialAvailable === false && (
        <p role="status">
          Este WhatsApp ya usó la prueba gratuita. Tu cuenta se va a crear en el
          plan Free: tu link toma turnos igual, y podés pasar a Básico o Pro
          cuando quieras.
        </p>
      )}
      {phoneVerification?.error && (
        <p role="alert">{phoneVerification.error}</p>
      )}

      <LocalityFields
        province={form.watch("province")}
        provinceInput={form.register("province")}
        cityInput={form.register("city")}
        provinceError={errors.province?.message}
        cityError={errors.city?.message}
      />
      <Field
        label="Dirección donde atendés"
        id="locationAddress"
        error={errors.locationAddress?.message}
      >
        <Input
          id="locationAddress"
          placeholder="Roca 123"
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
          placeholder="Estudio Centro"
          {...form.register("locationName")}
        />
      </Field>
    </div>
  );
}
