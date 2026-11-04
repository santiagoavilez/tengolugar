"use client";

import type { ChangeEvent } from "react";
import type { z } from "zod";
import { useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { BIO_MAX_LENGTH, OnboardSchema, slugify, slugProblem } from "@acme/db";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";

import type { SignedUpload } from "./photo-upload";
import { useDebouncedValue } from "~/lib/use-debounced-value";
import { PhotoUpload } from "./photo-upload";

type FormInput = z.input<typeof OnboardSchema>;
export type OnboardValues = z.output<typeof OnboardSchema>;

/** Server verdict for one slug (`account.checkSlug`). */
export interface SlugCheck {
  slug: string;
  available: boolean;
  reason?: "invalid" | "reserved" | "taken";
}

const SLUG_DEBOUNCE_MS = 400;
const UNAVAILABLE = "Ese link no está disponible";

export function OnboardingForm(props: {
  onSubmit: (values: OnboardValues) => void;
  isPending: boolean;
  errorMessage?: string;
  linkHost: string;
  cloudName?: string;
  signUpload: () => Promise<SignedUpload>;
  /** Latest availability verdict; only used when it matches the slug in the field. */
  slugCheck: SlugCheck | null;
  /** Called with the slug once it stopped changing (debounced), to be checked. */
  onSlugSettled: (slug: string) => void;
}) {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormInput, unknown, OnboardValues>({
    resolver: zodResolver(OnboardSchema),
    mode: "onTouched",
    defaultValues: {
      name: "",
      slug: "",
      whatsapp: "",
      locationAddress: "",
      locationName: "",
      bio: "",
      photoPublicId: "",
    },
  });

  // Once the barber edits the link by hand, it stops following the name.
  const slugEdited = useRef(false);

  const slug = watch("slug");
  const debouncedSlug = useDebouncedValue(slug, SLUG_DEBOUNCE_MS);
  const { onSlugSettled } = props;
  useEffect(() => {
    if (debouncedSlug && slugProblem(debouncedSlug) !== "invalid")
      onSlugSettled(debouncedSlug);
  }, [debouncedSlug, onSlugSettled]);

  const checked = props.slugCheck?.slug === slug ? props.slugCheck : null;
  const slugState =
    !slug || slugProblem(slug) === "invalid"
      ? "idle"
      : !checked
        ? "checking"
        : checked.available
          ? "available"
          : "unavailable";

  const slugErrorType = errors.slug?.type;
  const toastedFor = useRef<string | null>(null);
  useEffect(() => {
    if (slugState === "unavailable") {
      // A blur re-runs the resolver and wipes this manual error: put it back.
      if (slugErrorType !== "unavailable")
        setError("slug", { type: "unavailable", message: UNAVAILABLE });
      if (toastedFor.current !== slug) toast.error(UNAVAILABLE);
      toastedFor.current = slug;
      return;
    }
    toastedFor.current = null;
    if (slugState === "available" && slugErrorType === "unavailable")
      clearErrors("slug");
  }, [slugState, slug, slugErrorType, setError, clearErrors]);

  const nameField = register("name");
  const slugField = register("slug");

  const handleName = (event: ChangeEvent<HTMLInputElement>) => {
    void nameField.onChange(event);
    if (!slugEdited.current) setValue("slug", slugify(event.target.value));
  };
  const handleSlug = (event: ChangeEvent<HTMLInputElement>) => {
    event.target.value = event.target.value.toLowerCase().replace(/\s+/g, "-");
    // Clearing the field hands control back to the name.
    slugEdited.current = event.target.value !== "";
    void slugField.onChange(event);
  };

  const bioLength = (watch("bio") ?? "").length;
  const submitBlocked =
    props.isPending || slugState === "checking" || slugState === "unavailable";

  return (
    <form
      onSubmit={handleSubmit((values) => props.onSubmit(values))}
      noValidate
      className="space-y-6"
    >
      <PhotoUpload
        publicId={watch("photoPublicId") || null}
        cloudName={props.cloudName}
        signUpload={props.signUpload}
        onUploaded={(id) =>
          setValue("photoPublicId", id, {
            shouldValidate: true,
            shouldDirty: true,
          })
        }
        error={errors.photoPublicId?.message}
      />

      <Field label="Tu nombre" id="name" error={errors.name?.message}>
        <Input
          id="name"
          placeholder="Manuel Pérez"
          autoComplete="name"
          aria-invalid={!!errors.name}
          {...nameField}
          onChange={handleName}
        />
      </Field>

      <Field
        label="Tu link"
        id="slug"
        error={errors.slug?.message}
        hint="Es el link que compartís con tus clientes. Podés cambiarlo, por ejemplo por tu apodo."
      >
        <div className="flex items-center rounded-md border border-input shadow-sm focus-within:ring-1 focus-within:ring-ring">
          <span className="select-none pl-3 text-sm text-muted-foreground">
            {props.linkHost}/
          </span>
          <Input
            id="slug"
            placeholder="manuel-perez"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={!!errors.slug}
            className="border-0 pl-0 shadow-none focus-visible:ring-0"
            {...slugField}
            onChange={handleSlug}
          />
        </div>
        <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {slugState === "checking" && "Revisando..."}
          {slugState === "available" && (
            <span className="text-emerald-600">Disponible</span>
          )}
        </p>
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
          placeholder="2984 123456"
          autoComplete="tel"
          aria-invalid={!!errors.whatsapp}
          {...register("whatsapp")}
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
          {...register("locationAddress")}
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
          {...register("locationName")}
        />
      </Field>

      <Field label="Sobre vos (opcional)" id="bio" error={errors.bio?.message}>
        <Textarea
          id="bio"
          rows={3}
          placeholder="Contales a tus clientes qué hacés mejor."
          aria-invalid={!!errors.bio}
          {...register("bio")}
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

      {props.errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {props.errorMessage}
        </p>
      )}
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={submitBlocked}
      >
        {props.isPending ? "Creando..." : "Crear mi cuenta"}
      </Button>
    </form>
  );
}

function Field(props: {
  label: string;
  id: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      {props.children}
      {props.hint && (
        <p className="text-sm text-muted-foreground">{props.hint}</p>
      )}
      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}
    </div>
  );
}
