import type { UseFormRegisterReturn } from "react-hook-form";

import { ARGENTINA_PROVINCES } from "@acme/db";
import { Input } from "@acme/ui/input";

import georef from "~/data/georef-ar.json";
import { Field } from "./onboarding/field";

/** Suggestions are not validation: unlisted towns remain valid free text. */
export function LocalityFields(props: {
  province: string;
  provinceInput: UseFormRegisterReturn<"province">;
  cityInput: UseFormRegisterReturn<"city">;
  provinceError?: string;
  cityError?: string;
}) {
  const provinceId = georef.provincias.find(
    (p) => p.nombre === props.province,
  )?.id;
  const municipalities: Record<string, { id: string; nombre: string }[]> =
    georef.municipiosPorProvincia;
  const suggestions = provinceId ? (municipalities[provinceId] ?? []) : [];

  return (
    <>
      <Field label="Provincia" id="province" error={props.provinceError}>
        <select
          id="province"
          autoComplete="address-level1"
          aria-invalid={!!props.provinceError}
          className="h-11 w-full rounded-md border bg-background px-3"
          {...props.provinceInput}
        >
          <option value="">Elegí tu provincia</option>
          {ARGENTINA_PROVINCES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Ciudad"
        id="city"
        error={props.cityError}
        hint="Si tu localidad no aparece, escribila igual."
      >
        <Input
          id="city"
          autoComplete="address-level2"
          list="city-suggestions"
          maxLength={120}
          aria-invalid={!!props.cityError}
          {...props.cityInput}
        />
        <datalist id="city-suggestions">
          {suggestions.map((city) => (
            <option key={city.id} value={city.nombre} />
          ))}
        </datalist>
      </Field>
    </>
  );
}
