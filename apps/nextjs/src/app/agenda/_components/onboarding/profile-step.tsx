import { Input } from "@acme/ui/input";

import type { StepProps } from "./types";
import { PhotoUpload } from "../photo-upload";
import { Field } from "./field";

export function ProfileStep(props: StepProps) {
  const { form, slug } = props;
  const { errors } = form.formState;

  return (
    <div className="space-y-6">
      <PhotoUpload
        publicId={form.watch("photoPublicId") || null}
        cloudName={props.cloudName}
        signUpload={props.signUpload}
        onUploaded={(id) =>
          form.setValue("photoPublicId", id, {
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
          {...slug.nameProps}
        />
      </Field>

      <Field
        label="Tu link"
        id="slug"
        error={errors.slug?.message}
        hint="Es el link que compartís con tus clientes. Podés cambiarlo, por ejemplo por tu apodo."
      >
        <div className="flex h-9 items-center rounded-md border border-input shadow-sm focus-within:ring-1 focus-within:ring-ring">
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
            {...slug.slugProps}
          />
        </div>
        <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {slug.state === "checking" && "Revisando..."}
          {slug.state === "available" && (
            <span className="text-emerald-600">Disponible</span>
          )}
        </p>
      </Field>
    </div>
  );
}
