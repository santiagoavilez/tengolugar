"use client";

import type { FormEvent } from "react";
import { useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
} from "@radix-ui/react-icons";
import { useForm } from "react-hook-form";

import { OnboardSchema } from "@acme/db";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@acme/ui/card";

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
    <form onSubmit={handleSubmit} noValidate>
      <Card className="border-0 bg-transparent shadow-none sm:border sm:bg-card sm:shadow">
        <CardHeader className="space-y-5 px-0 sm:px-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className="flex size-7 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
              >
                T
              </span>
              <span className="font-semibold tracking-tight">Turnos</span>
            </div>
            <Badge variant="secondary">
              Paso {wizard.index + 1} de {wizard.count}
            </Badge>
          </div>
          <StepProgress steps={ONBOARDING_STEPS} index={wizard.index} />
        </CardHeader>

        <CardContent className="space-y-6 px-0 sm:px-6">
          <header className="space-y-1">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="text-lg font-semibold tracking-tight outline-none"
            >
              {wizard.step.title}
            </h2>
            <p className="text-sm text-muted-foreground">
              {wizard.step.description}
            </p>
          </header>

          <div
            key={wizard.index}
            className="duration-300 animate-in fade-in slide-in-from-right-4 motion-reduce:animate-none"
          >
            <Component
              form={form}
              slug={slug}
              linkHost={props.linkHost}
              cloudName={props.cloudName}
              signUpload={props.signUpload}
            />
          </div>

          {showAlert && (
            <p role="alert" className="text-sm text-destructive">
              {submitError.message}
            </p>
          )}
        </CardContent>

        <CardFooter className="sticky bottom-0 -mx-4 justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:px-6 sm:backdrop-blur-none">
          {!wizard.isFirst && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={wizard.back}
            >
              <ArrowLeftIcon aria-hidden />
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
              {props.isPending ? (
                "Creando..."
              ) : (
                <>
                  <CheckIcon aria-hidden />
                  Crear mi cuenta
                </>
              )}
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
              <ArrowRightIcon aria-hidden />
            </Button>
          )}
        </CardFooter>
      </Card>
    </form>
  );
}
