import { BIO_MAX_LENGTH } from "@acme/db";
import { Textarea } from "@acme/ui/textarea";

import type { StepProps } from "./types";
import { photoUrl } from "~/lib/cloudinary";
import { Field } from "./field";

export function AboutStep({ form, linkHost, cloudName }: StepProps) {
  const { errors } = form.formState;
  const values = form.watch();
  const bioLength = (values.bio ?? "").length;
  const shopName = values.locationName?.trim();

  return (
    <div className="space-y-8">
      <Field label="Sobre vos (opcional)" id="bio" error={errors.bio?.message}>
        <Textarea
          id="bio"
          rows={3}
          placeholder="Contales a tus clientes qué hacés mejor."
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

      <section aria-labelledby="review-title" className="space-y-3">
        <h3 id="review-title" className="font-medium">
          Revisá tus datos
        </h3>
        <div className="flex items-center gap-3">
          {cloudName && values.photoPublicId && (
            // eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL
            <img
              src={photoUrl({
                cloudName,
                publicId: values.photoPublicId,
                size: 160,
              })}
              alt="Tu foto"
              className="size-14 rounded-full object-cover"
            />
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold">{values.name.trim()}</p>
            <p className="truncate text-sm text-muted-foreground">
              {`${linkHost}/${values.slug}`}
            </p>
          </div>
        </div>
        <dl className="space-y-2 text-sm">
          <ReviewRow term="WhatsApp" value={values.whatsapp.trim()} />
          <ReviewRow
            term="Dirección"
            value={[
              values.locationAddress.trim(),
              values.city.trim(),
              values.province,
            ]
              .filter(Boolean)
              .join(", ")}
          />
          <ReviewRow
            term="Local"
            value={shopName?.length ? shopName : "Atiendo en mi domicilio"}
          />
        </dl>
      </section>
    </div>
  );
}

function ReviewRow(props: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 rounded-lg bg-muted/50 px-4 py-3">
      <dt className="text-muted-foreground">{props.term}</dt>
      <dd className="text-right font-medium">{props.value}</dd>
    </div>
  );
}
