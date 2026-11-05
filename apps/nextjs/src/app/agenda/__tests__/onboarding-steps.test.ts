import { describe, expect, it } from "vitest";

import { OnboardSchema } from "@acme/db";

import { ONBOARDING_STEPS } from "../_components/onboarding/onboarding-steps";

describe("onboarding steps", () => {
  it("assigns every schema field to exactly one step", () => {
    const owners = ONBOARDING_STEPS.flatMap((step) => step.fields);

    // A new schema field fails here until it is added to a step's `fields`.
    expect([...owners].sort()).toEqual(Object.keys(OnboardSchema.shape).sort());
  });

  it("gives every step a unique id, a title and a description", () => {
    const ids = ONBOARDING_STEPS.map((step) => step.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const step of ONBOARDING_STEPS) {
      expect(step.title).not.toBe("");
      expect(step.description).not.toBe("");
    }
  });

  it("gives every step an icon and a short label", () => {
    for (const step of ONBOARDING_STEPS) {
      expect(step.icon).toBeDefined();
      expect(step.label).not.toBe("");
      expect(step.label.length).toBeLessThanOrEqual(12);
    }
  });
});
