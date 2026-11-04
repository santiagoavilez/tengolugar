"use client";

import type { FormEvent } from "react";
import type { z } from "zod";
import { useState } from "react";

import { OnboardSchema } from "@acme/db";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";

export type OnboardValues = z.infer<typeof OnboardSchema>;

const TIMEZONES = [
  "America/Argentina/Buenos_Aires",
  "America/Montevideo",
  "America/Santiago",
  "America/Asuncion",
  "America/Sao_Paulo",
  "America/Bogota",
  "America/Mexico_City",
];

// The shared schema's messages are English; the UI shows its own Spanish copy.
const FIELD_ERRORS: Record<string, string> = {
  name: "Ingresá tu nombre",
  slug: "Usá solo minúsculas, números y guiones",
};

const blankToUndefined = (value: string) => value.trim() || undefined;

export function OnboardingForm(props: {
  onSubmit: (values: OnboardValues) => void;
  isPending: boolean;
  errorMessage?: string;
  linkHost: string;
}) {
  const [fields, setFields] = useState({
    name: "",
    slug: "",
    timezone: TIMEZONES[0] ?? "",
    whatsapp: "",
    locationName: "",
    locationAddress: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (key: keyof typeof fields) => (value: string) =>
    setFields((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = OnboardSchema.safeParse({
      ...fields,
      whatsapp: blankToUndefined(fields.whatsapp),
      locationName: blankToUndefined(fields.locationName),
      locationAddress: blankToUndefined(fields.locationAddress),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        next[key] ??= FIELD_ERRORS[key] ?? "Valor inválido";
      }
      setErrors(next);
      return;
    }
    setErrors({});
    props.onSubmit(parsed.data);
  };

  const field = (
    key: keyof typeof fields,
    label: string,
    extra: { placeholder?: string; hint?: string; inputMode?: "tel" } = {},
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={key}>{label}</Label>
      <Input
        id={key}
        value={fields[key]}
        onChange={(e) => set(key)(e.target.value)}
        placeholder={extra.placeholder}
        inputMode={extra.inputMode}
        aria-invalid={!!errors[key]}
      />
      {extra.hint && (
        <p className="text-sm text-muted-foreground">{extra.hint}</p>
      )}
      {errors[key] && <p className="text-sm text-destructive">{errors[key]}</p>}
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {field("name", "Tu nombre", { placeholder: "Juan Pérez" })}
      {field("slug", "Tu link público", {
        placeholder: "juan-perez",
        hint: `${props.linkHost}/${fields.slug}`,
      })}
      <div className="space-y-1.5">
        <Label htmlFor="timezone">Zona horaria</Label>
        <select
          id="timezone"
          value={fields.timezone}
          onChange={(e) => set("timezone")(e.target.value)}
          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-sm md:text-sm"
        >
          {TIMEZONES.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
      </div>
      {field("whatsapp", "WhatsApp (opcional)", {
        placeholder: "+54 9 11 5555 5555",
        inputMode: "tel",
      })}
      {field("locationName", "Nombre del local (opcional)")}
      {field("locationAddress", "Dirección del local (opcional)")}
      {props.errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {props.errorMessage}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={props.isPending}>
        {props.isPending ? "Creando..." : "Crear mi cuenta"}
      </Button>
    </form>
  );
}
