"use client";

import type { FormEvent } from "react";
import { useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "lucide-react";
import { useForm } from "react-hook-form";

import { OnboardSchema, slugify } from "@acme/db";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@acme/ui/card";

import type {
  OnboardField,
  OnboardInput,
  OnboardValues,
} from "./onboarding/types";
import type { SlugCheck } from "./onboarding/use-slug-availability";
import type { PhoneCodePort } from "~/components/signup-phone-verification";
import type { SignedUpload } from "~/lib/uploads/cloudinary-upload";
import { useSignupPhone } from "~/components/use-signup-phone";
import { useMultiStepForm } from "~/lib/use-multi-step-form";
import { ONBOARDING_STEPS } from "./onboarding/onboarding-steps";
import { StepProgress } from "./onboarding/step-progress";
import { useSlugAvailability } from "./onboarding/use-slug-availability";

export type { OnboardValues, SlugCheck };

export function OnboardingForm(props: {
  initialName?: string;
  phoneCode: PhoneCodePort;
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
      name: props.initialName ?? "",
      slug: props.initialName ? slugify(props.initialName) : "",
      whatsapp: "",
      locationAddress: "",
      city: "",
      province: "",
      locationName: "",
      bio: "",
      photoPublicId: "",
    },
  });
  const phoneVerification = useSignupPhone(
    props.phoneCode,
    form.watch("whatsapp"),
  );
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
    validate: async (fields) => {
      // trigger() does not touch fields: without this, "onTouched" would not
      // re-validate the errored ones while the barber fixes them.
      for (const field of fields)
        form.setValue(field, form.getValues(field), { shouldTouch: true });
      return (
        (await form.trigger([...fields], { shouldFocus: true })) &&
        !slugBlocks(fields) &&
        (!fields.some((field) => field === "whatsapp") ||
          !phoneVerification.blocked)
      );
    },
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

  const submit = form.handleSubmit((values) => {
    if (phoneVerification.blocked) {
      wizard.goToField("whatsapp");
      return;
    }
    props.onSubmit({
      ...values,
      phoneProofToken: phoneVerification.proof?.proofToken,
    });
  });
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
          <div className="flex justify-end">
            <Badge variant="secondary">
              Paso {wizard.index + 1} de {wizard.count}
            </Badge>
          </div>
          <StepProgress steps={ONBOARDING_STEPS} index={wizard.index} />
        </CardHeader>

        <CardContent className="space-y-6 px-0 pb-6 sm:px-6">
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
            className="duration-300 animate-in fade-in slide-in-from-right-4 motion-reduce:animate-none [&_input]:scroll-mb-28 [&_textarea]:scroll-mb-28"
          >
            <Component
              form={form}
              slug={slug}
              linkHost={props.linkHost}
              cloudName={props.cloudName}
              signUpload={props.signUpload}
              phoneVerification={phoneVerification}
            />
          </div>

          {showAlert && (
            <p role="alert" className="text-sm text-destructive">
              {submitError.message}
            </p>
          )}
        </CardContent>

        <CardFooter className="sticky bottom-0 -mx-4 justify-between gap-3 border-t bg-background/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:px-6 sm:backdrop-blur-none">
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
              disabled={
                slugBlocks(wizard.step.fields) ||
                (wizard.step.fields.some((field) => field === "whatsapp") &&
                  phoneVerification.blocked)
              }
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
