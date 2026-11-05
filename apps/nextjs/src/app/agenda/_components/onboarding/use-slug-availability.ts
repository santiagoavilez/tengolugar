import type { ChangeEvent } from "react";
import { useEffect, useRef } from "react";

import { slugify, slugProblem } from "@acme/db";
import { toast } from "@acme/ui/toast";

import type { OnboardForm } from "./types";
import { useDebouncedValue } from "~/lib/use-debounced-value";

/** Server verdict for one slug (`account.checkSlug`). */
export interface SlugCheck {
  slug: string;
  available: boolean;
  reason?: "invalid" | "reserved" | "taken";
}

const SLUG_DEBOUNCE_MS = 400;
const UNAVAILABLE = "Ese link no está disponible";

/**
 * The public link next to the name: follows the name until edited by hand,
 * is checked on the server once typing pauses, and an unavailable verdict
 * becomes a field error plus a toast.
 */
export function useSlugAvailability(args: {
  form: OnboardForm;
  /** Latest verdict; only used when it matches the slug in the field. */
  slugCheck: SlugCheck | null;
  /** Called with the slug once it stopped changing, to be checked. */
  onSlugSettled: (slug: string) => void;
}) {
  const { form, slugCheck, onSlugSettled } = args;
  const { register, watch, setValue, setError, clearErrors, getFieldState } =
    form;

  // Once the barber edits the link by hand, it stops following the name.
  const slugEdited = useRef(false);

  const slug = watch("slug");
  const debouncedSlug = useDebouncedValue(slug, SLUG_DEBOUNCE_MS);
  useEffect(() => {
    if (debouncedSlug && slugProblem(debouncedSlug) !== "invalid")
      onSlugSettled(debouncedSlug);
  }, [debouncedSlug, onSlugSettled]);

  const checked = slugCheck?.slug === slug ? slugCheck : null;
  const state =
    !slug || slugProblem(slug) === "invalid"
      ? "idle"
      : !checked
        ? "checking"
        : checked.available
          ? "available"
          : "unavailable";

  const errorType = form.formState.errors.slug?.type;
  const toastedFor = useRef<string | null>(null);
  useEffect(() => {
    if (state === "unavailable") {
      // A blur re-runs the resolver and wipes this manual error: put it back.
      if (errorType !== "unavailable")
        setError("slug", { type: "unavailable", message: UNAVAILABLE });
      if (toastedFor.current !== slug) toast.error(UNAVAILABLE);
      toastedFor.current = slug;
      return;
    }
    toastedFor.current = null;
    if (state === "available" && errorType === "unavailable")
      clearErrors("slug");
  }, [state, slug, errorType, setError, clearErrors]);

  const nameField = register("name");
  const slugField = register("slug");

  return {
    state,
    nameProps: {
      ...nameField,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        void nameField.onChange(event);
        if (!slugEdited.current)
          setValue("slug", slugify(event.target.value), {
            // The auto-filled link must clear its own error once step 1 was attempted.
            shouldValidate: getFieldState("slug").isTouched,
          });
      },
    },
    slugProps: {
      ...slugField,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        event.target.value = event.target.value
          .toLowerCase()
          .replace(/\s+/g, "-");
        // Clearing the field hands control back to the name.
        slugEdited.current = event.target.value !== "";
        void slugField.onChange(event);
      },
    },
  };
}

export type SlugAvailability = ReturnType<typeof useSlugAvailability>;
