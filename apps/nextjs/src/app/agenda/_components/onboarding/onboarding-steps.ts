import type { ComponentType } from "react";

import type { OnboardField, StepProps } from "./types";
import { AboutStep } from "./about-step";
import { ContactStep } from "./contact-step";
import { ProfileStep } from "./profile-step";

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  /** Schema fields this step owns; "Siguiente" validates exactly these. */
  fields: readonly OnboardField[];
  Component: ComponentType<StepProps>;
}

/**
 * The onboarding flow. New field: add it to `OnboardSchema`, list it in one
 * step's `fields` and render it in that step's component (a test fails until
 * every schema field has exactly one step). New step: one entry + one component.
 */
export const ONBOARDING_STEPS = [
  {
    id: "profile",
    title: "Tu perfil",
    description: "Así te van a ver tus clientes.",
    fields: ["photoPublicId", "name", "slug"],
    Component: ProfileStep,
  },
  {
    id: "contact",
    title: "Contacto y ubicación",
    description: "Para que tus clientes te escriban y sepan dónde encontrarte.",
    fields: ["whatsapp", "locationAddress", "locationName"],
    Component: ContactStep,
  },
  {
    id: "about",
    title: "Sobre vos",
    description:
      "Contá algo de vos y revisá los datos antes de crear tu cuenta.",
    fields: ["bio"],
    Component: AboutStep,
  },
] as const satisfies readonly OnboardingStep[];
