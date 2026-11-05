import { useCallback, useState } from "react";

/**
 * Step navigation for a form that spans several screens. It only knows which
 * fields each step owns; the caller decides what "valid" means (`validate`)
 * and what happens on the last step (usually the form's own submit).
 */
export function useMultiStepForm<
  TStep extends { readonly fields: readonly string[] },
>(options: {
  steps: readonly TStep[];
  /** Validates the given fields; resolves true when the user may move on. */
  validate: (fields: TStep["fields"]) => Promise<boolean>;
}) {
  const { steps, validate } = options;
  const [index, setIndex] = useState(0);
  const step = steps[index];
  if (!step) throw new Error("useMultiStepForm needs at least one step");
  const isLast = index === steps.length - 1;

  const next = async () => {
    if (isLast) return false;
    if (!(await validate(step.fields))) return false;
    setIndex(index + 1);
    return true;
  };
  const back = () => setIndex((current) => Math.max(0, current - 1));
  const goToField = useCallback(
    (field: TStep["fields"][number]) => {
      const owner = steps.findIndex((s) => s.fields.includes(field));
      if (owner !== -1) setIndex(owner);
    },
    [steps],
  );

  return {
    index,
    step,
    count: steps.length,
    isFirst: index === 0,
    isLast,
    next,
    back,
    goToField,
  };
}
