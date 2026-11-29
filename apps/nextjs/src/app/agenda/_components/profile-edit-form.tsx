"use client";

import type { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { BIO_MAX_LENGTH, EditProfileSchema } from "@acme/db";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Textarea } from "@acme/ui/textarea";

import type { PhoneCodePort } from "~/components/signup-phone-verification";
import { SignupPhoneVerification } from "~/components/signup-phone-verification";
import { useSignupPhone } from "~/components/use-signup-phone";
import { LocalityFields } from "./locality-fields";
import { Field } from "./onboarding/field";

type EditProfileInput = z.input<typeof EditProfileSchema>;
export type EditProfileValues = z.output<typeof EditProfileSchema>;

/** Profile fields form; the link is shown but never editable (shared links would break). */
export function ProfileEditForm(props: {
  phoneCode: PhoneCodePort;
  defaultValues: EditProfileInput;
  publicLink: string;
  onSubmit: (values: EditProfileValues) => void;
  onCancel: () => void;
  isPending: boolean;
  submitError?: string;
}) {
  const form = useForm<EditProfileInput, unknown, EditProfileValues>({
    resolver: zodResolver(EditProfileSchema),
    mode: "onTouched",
    defaultValues: props.defaultValues,
  });
  const { errors } = form.formState;
  const phoneVerification = useSignupPhone(
    props.phoneCode,
    form.watch("whatsapp"),
    props.defaultValues.whatsapp,
  );
  const bioLength = (form.watch("bio") ?? "").length;

  return (
    <form
      onSubmit={form.handleSubmit((values) => {
        if (!phoneVerification.blocked)
          props.onSubmit({
            ...values,
            phoneProofToken: phoneVerification.proof?.proofToken,
          });
      })}
      noValidate
      className="space-y-6"
    >
      <Field label="Tu nombre" id="name" error={errors.name?.message}>
        <Input
          id="name"
          autoComplete="name"
          aria-invalid={!!errors.name}
          {...form.register("name")}
        />
      </Field>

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
          autoComplete="tel"
          aria-invalid={!!errors.whatsapp}
          {...form.register("whatsapp")}
        />
      </Field>

      {phoneVerification.required && !phoneVerification.proof && (
        <SignupPhoneVerification
          key={phoneVerification.phone}
          phone={phoneVerification.phone}
          port={phoneVerification.port}
          onVerified={phoneVerification.onVerified}
        />
      )}
      {phoneVerification.proof && <p role="status">WhatsApp verificado</p>}
      {phoneVerification.error && <p role="alert">{phoneVerification.error}</p>}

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
        <Input id="locationName" {...form.register("locationName")} />
      </Field>

      <Field label="Sobre vos (opcional)" id="bio" error={errors.bio?.message}>
        <Textarea
          id="bio"
          rows={3}
          aria-invalid={!!errors.bio}
          {...form.register("bio")}
        />
        <p
          className={
            bioLength > BIO_MAX_LENGTH
              ? "text-right text-sm text-destructive"
              : "text-right text-sm text-muted-foreground"
          }
        >
          {bioLength}/{BIO_MAX_LENGTH}
        </p>
      </Field>

      <Field
        label="Monto de la seña en pesos"
        id="depositAmount"
        error={errors.depositAmount?.message}
        hint="Dejá el monto vacío si no pedís seña."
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
        hint="Completá también el alias para pedir una seña."
      >
        <Input
          id="transferAlias"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={!!errors.transferAlias}
          {...form.register("transferAlias", {
            setValueAs: (value: unknown) =>
              typeof value === "string" ? value.trim() || null : null,
          })}
        />
      </Field>

      <div className="space-y-1.5">
        <p className="text-sm font-medium">Tu link</p>
        <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
          {props.publicLink}
        </p>
        <p className="text-sm text-muted-foreground">
          Tu link no se puede cambiar: ya lo compartiste con tus clientes.
        </p>
      </div>

      {props.submitError && (
        <p role="alert" className="text-sm text-destructive">
          {props.submitError}
        </p>
      )}

      <div className="flex gap-3">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={props.onCancel}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          size="lg"
          className="flex-1"
          disabled={props.isPending || phoneVerification.blocked}
        >
          {props.isPending ? "Guardando..." : "Guardar cambios"}
        </Button>
      </div>
    </form>
  );
}
