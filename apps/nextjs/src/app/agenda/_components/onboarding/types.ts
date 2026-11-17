import type { UseFormReturn } from "react-hook-form";
import type { z } from "zod";

import type { OnboardSchema } from "@acme/db";

import type { SlugAvailability } from "./use-slug-availability";
import type { useSignupPhone } from "~/components/use-signup-phone";
import type { SignedUpload } from "~/lib/uploads/cloudinary-upload";

/** What the fields hold while typing; `OnboardValues` is what the API receives. */
export type OnboardInput = z.input<typeof OnboardSchema>;
export type OnboardValues = z.output<typeof OnboardSchema>;
export type OnboardField = keyof OnboardInput;
export type OnboardForm = UseFormReturn<OnboardInput, unknown, OnboardValues>;

/** Everything a step may need; each step takes what it uses. */
export interface StepProps {
  form: OnboardForm;
  slug: SlugAvailability;
  linkHost: string;
  cloudName?: string;
  signUpload: () => Promise<SignedUpload>;
  phoneVerification?: ReturnType<typeof useSignupPhone>;
}
