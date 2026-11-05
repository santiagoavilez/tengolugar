"use client";

import type { FormEvent } from "react";
import { useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { OnboardSchema } from "@acme/db";
import { Button } from "@acme/ui/button";

import type {
  OnboardField,
  OnboardInput,
  OnboardValues,
} from "./onboarding/types";
import type { SlugCheck } from "./onboarding/use-slug-availability";
import type { SignedUpload } from "./photo-upload";
import { useMultiStepForm } from "~/lib/use-multi-step-form";
import { ONBOARDING_STEPS } from "./onboarding/onboarding-steps";
import { StepProgress } from "./onboarding/step-progress";
import { useSlugAvailability } from "./onboarding/use-slug-availability";

export type { OnboardValues, SlugCheck };

export function OnboardingForm(props: {
  onSubmit: (values: OnboardValues) => void;
  isPending: boolean;
  /** `code` is the tRPC error code; a CONFLICT is a taken link. */
  submitError?: { message: string; code?: string };
  linkHost: string;
  cloudName?: string;
  signUpload: () => Promise<SignedUpload>;
  slugCheck: SlugCheck | null;
  onSlugSettled: (slug: string) => void;
}) {
  const form = useForm<OnboardInput, unknown, OnboardValues>({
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
  const slug = useSlugAvailability({
    form,
    slugCheck: props.slugCheck,
    onSlugSettled: props.onSlugSettled,
  });

  // A step with the link cannot be left while the verdict is pending or negative.
  const slugBlocks = (fields: readonly OnboardField[]) =>
    fields.includes("slug") &&
    (slug.state === "checking" || slug.state === "unavailable");

  const wizard = useMultiStepForm({
    steps: ONBOARDING_STEPS,
    validate: async (fields) =>
      (await form.trigger([...fields], { shouldFocus: true })) &&
      !slugBlocks(fields),
  });
  const { Component } = wizard.step;

  // Move focus to the new step's heading so keyboard and screen-reader users land on it.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) firstRender.current = false;
    else headingRef.current?.focus();
  }, [wizard.index]);

  // A taken link is fixed on step 1, whichever step submitted it.
  const { submitError } = props;
  const { setError } = form;
  const { goToField } = wizard;
  useEffect(() => {
    if (submitError?.code !== "CONFLICT") return;
    setError("slug", { type: "server", message: submitError.message });
    goToField("slug");
  }, [submitError, setError, goToField]);

  const submit = form.handleSubmit((values) => props.onSubmit(values));
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (wizard.isLast) return void submit(event);
    // Enter inside a field moves forward instead of submitting early.
    event.preventDefault();
    void wizard.next();
  };

  const showAlert = submitError && submitError.code !== "CONFLICT";

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <StepProgress current={wizard.index + 1} total={wizard.count} />
      <header className="space-y-1">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold outline-none"
        >
          {wizard.step.title}
        </h2>
        <p className="text-sm text-muted-foreground">
          {wizard.step.description}
        </p>
      </header>

      <Component
        form={form}
        slug={slug}
        linkHost={props.linkHost}
        cloudName={props.cloudName}
        signUpload={props.signUpload}
      />

      {showAlert && (
        <p role="alert" className="text-sm text-destructive">
          {submitError.message}
        </p>
      )}

      <div className="sticky bottom-0 -mx-4 flex gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur">
        {!wizard.isFirst && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={wizard.back}
          >
            Atrás
          </Button>
        )}
        {wizard.isLast ? (
          <Button
            key="submit"
            type="submit"
            size="lg"
            className="flex-1"
            disabled={props.isPending}
          >
            {props.isPending ? "Creando..." : "Crear mi cuenta"}
          </Button>
        ) : (
          <Button
            key="next"
            type="submit"
            size="lg"
            className="flex-1"
            disabled={slugBlocks(wizard.step.fields)}
          >
            Siguiente
          </Button>
        )}
      </div>
    </form>
  );
}
