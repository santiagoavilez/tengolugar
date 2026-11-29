import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SignedIn, SignedOut, SignOutButton } from "@clerk/nextjs";

import { slugify } from "@acme/db";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

import type { OnboardingDraft } from "~/lib/onboarding-draft";
import { TRIAL_HREF } from "~/app/_components/landing/create-agenda";
import { Field } from "~/app/agenda/_components/onboarding/field";
import {
  DraftHoursSchema,
  DraftNameSchema,
  DraftServiceSchema,
} from "~/lib/onboarding-draft";
import { toMinutes, toTime } from "~/lib/schedule-week";
import { formatDuration, formatPrice } from "~/lib/service-format";
import { DraftHoursFields } from "./draft-hours-fields";
import { DraftServiceFields } from "./draft-service-fields";

const TITLES = [
  "Tu negocio",
  "Tu primer servicio",
  "Tus horarios",
  "Vista previa de tu link",
] as const;

type Service = NonNullable<OnboardingDraft["service"]>;

export function DraftForm({
  initialDraft,
  linkHost,
  onSave,
}: {
  initialDraft: OnboardingDraft | null;
  linkHost: string;
  onSave: (draft: OnboardingDraft) => boolean;
}) {
  const [step, setStep] = useState<0 | 1 | 2 | 3>(
    initialDraft?.hours ? 3 : initialDraft?.service ? 2 : initialDraft ? 1 : 0,
  );
  const [name, setName] = useState(initialDraft?.name ?? "");
  const [service, setService] = useState<Service>(
    initialDraft?.service ?? { name: "", durationMin: 30 },
  );
  const [days, setDays] = useState(initialDraft?.hours?.days ?? []);
  const [range, setRange] = useState({
    start: toTime(initialDraft?.hours?.startMinute ?? 540),
    end: toTime(initialDraft?.hours?.endMinute ?? 1080),
  });
  const [draft, setDraft] = useState(initialDraft);
  const [error, setError] = useState<string>();
  const [serviceErrors, setServiceErrors] =
    useState<Partial<Record<keyof Service, string[]>>>();
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) heading.current?.focus();
    previousStep.current = step;
  }, [step]);

  const saveCheckpoint = (checkpoint: OnboardingDraft, next: 1 | 2 | 3) => {
    setStorageUnavailable(!onSave(checkpoint));
    setDraft(checkpoint);
    setStep(next);
  };

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setServiceErrors(undefined);

    if (step === 0) {
      const result = DraftNameSchema.safeParse(name);
      if (!result.success) {
        setError(
          name.trim()
            ? result.error.issues[0]?.message
            : "Ingresá el nombre del negocio o rubro",
        );
        return;
      }
      saveCheckpoint({ version: 1, name: result.data }, 1);
      return;
    }

    if (step === 1 && draft) {
      const result = DraftServiceSchema.safeParse(service);
      if (!result.success) {
        setServiceErrors(result.error.flatten().fieldErrors);
        return;
      }
      saveCheckpoint({ version: 1, name: draft.name, service: result.data }, 2);
      return;
    }

    if (step === 2 && draft) {
      const result = DraftHoursSchema.safeParse({
        days,
        startMinute: toMinutes(range.start) ?? -1,
        endMinute: range.end === "24:00" ? 1440 : (toMinutes(range.end) ?? -1),
      });
      if (!result.success) {
        setError(result.error.issues[0]?.message);
        return;
      }
      saveCheckpoint({ ...draft, hours: result.data }, 3);
    }
  }

  const back = () => {
    setError(undefined);
    setServiceErrors(undefined);
    setStep(step === 3 ? 2 : step === 2 ? 1 : 0);
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 sm:p-6">
      <header className="flex flex-col gap-1">
        {step < 3 && (
          <p className="text-sm text-muted-foreground">Paso {step + 1} de 3</p>
        )}
        <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">
          {TITLES[step]}
        </h2>
      </header>
      {step === 3 && draft?.service ? (
        <>
          <p className="break-all rounded-md bg-muted p-3 font-semibold">
            {linkHost}/{slugify(draft.name) || "tu-link"}
          </p>
          <p className="text-sm text-muted-foreground">
            Es un ejemplo. El link todavía no está activo ni reservado.
          </p>
          <p>
            {draft.service.name} · {formatDuration(draft.service.durationMin)} ·{" "}
            {formatPrice(draft.service.price ?? 0)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="lg" onClick={back}>
              Atrás
            </Button>
            <SignedOut>
              <Button asChild size="lg">
                <Link href={TRIAL_HREF} onClick={() => onSave(draft)}>
                  Crear mi agenda gratis
                </Link>
              </Button>
            </SignedOut>
            {/* An open session (the demo) would make sign-in land back in it. */}
            <SignedIn>
              <SignOutButton redirectUrl={TRIAL_HREF}>
                <Button size="lg" onClick={() => onSave(draft)}>
                  Crear mi agenda gratis
                </Button>
              </SignOutButton>
            </SignedIn>
          </div>
        </>
      ) : (
        <form noValidate onSubmit={next} className="flex flex-col gap-4">
          {step === 0 && (
            <Field
              label="Nombre del negocio o rubro"
              id="draft-name"
              error={error}
            >
              <Input
                id="draft-name"
                value={name}
                aria-invalid={!!error}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
          )}
          {step === 1 && (
            <DraftServiceFields
              service={service}
              errors={serviceErrors}
              onChange={setService}
            />
          )}
          {step === 2 && (
            <>
              <DraftHoursFields
                days={days}
                range={range}
                onDaysChange={setDays}
                onRangeChange={setRange}
              />
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </>
          )}
          <div className="flex gap-2">
            {step > 0 && (
              <Button type="button" variant="outline" size="lg" onClick={back}>
                Atrás
              </Button>
            )}
            <Button type="submit" size="lg">
              {step === 2 ? "Ver vista previa" : "Siguiente"}
            </Button>
          </div>
        </form>
      )}
      {storageUnavailable && (
        <p role="status" className="text-sm text-muted-foreground">
          No pudimos guardar el borrador en este navegador. Podés registrarte
          igual y cargar los datos después.
        </p>
      )}
    </section>
  );
}
