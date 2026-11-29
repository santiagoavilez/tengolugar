import { SERVICE_MAX_DURATION_MIN, SERVICE_MAX_PRICE } from "@acme/db";
import { Input } from "@acme/ui/input";

import type { OnboardingDraft } from "~/lib/onboarding-draft";
import { Field } from "~/app/agenda/_components/onboarding/field";
import { Chips } from "~/app/agenda/_components/services/chips";
import { Stepper } from "~/app/agenda/_components/services/stepper";
import { formatDuration, formatPrice } from "~/lib/service-format";

type Service = NonNullable<OnboardingDraft["service"]>;

export function DraftServiceFields({
  service,
  errors,
  onChange,
}: {
  service: Service;
  errors?: Partial<Record<keyof Service, string[]>>;
  onChange: (service: Service) => void;
}) {
  const { name, durationMin, price } = service;
  const minutes = Number.isFinite(durationMin) ? durationMin : 0;
  const pesos = price ?? 0;
  const changeDuration = (durationMin: number) =>
    onChange({ ...service, durationMin });
  const changePrice = (value: number) =>
    onChange({ ...service, price: Number.isNaN(value) ? undefined : value });

  return (
    <>
      <Field
        label="Nombre del servicio"
        id="draft-service"
        error={errors?.name?.[0]}
      >
        <Input
          id="draft-service"
          value={name}
          placeholder="Manicura"
          aria-invalid={!!errors?.name}
          onChange={(event) =>
            onChange({ ...service, name: event.target.value })
          }
        />
      </Field>
      <Field
        label="Duración"
        id="draft-duration"
        error={errors?.durationMin?.[0]}
        hint={minutes > 0 ? formatDuration(minutes) : undefined}
      >
        <div className="flex flex-col gap-2">
          <Chips
            label="Duraciones comunes"
            values={[30, 45, 60, 90]}
            selected={durationMin}
            format={formatDuration}
            onPick={changeDuration}
          />
          <Stepper
            id="draft-duration"
            value={durationMin}
            placeholder="Minutos"
            invalid={!!errors?.durationMin}
            lessLabel="Restar 15 minutos"
            moreLabel="Sumar 15 minutos"
            canLess={minutes > 1}
            canMore={minutes < SERVICE_MAX_DURATION_MIN}
            onChange={changeDuration}
            onLess={() => changeDuration(Math.max(1, minutes - 15))}
            onMore={() =>
              changeDuration(Math.min(SERVICE_MAX_DURATION_MIN, minutes + 15))
            }
          />
        </div>
      </Field>
      <Field
        label="Precio (opcional)"
        id="draft-price"
        error={errors?.price?.[0]}
        hint={
          price === undefined
            ? "Si lo dejás vacío, el servicio se carga con $0."
            : formatPrice(price)
        }
      >
        <Stepper
          id="draft-price"
          value={price}
          placeholder="Pesos"
          invalid={!!errors?.price}
          lessLabel="Restar $500"
          moreLabel="Sumar $500"
          canLess={pesos > 0}
          canMore={pesos < SERVICE_MAX_PRICE}
          onChange={changePrice}
          onLess={() => changePrice(Math.max(0, pesos - 500))}
          onMore={() => changePrice(Math.min(SERVICE_MAX_PRICE, pesos + 500))}
        />
      </Field>
    </>
  );
}
