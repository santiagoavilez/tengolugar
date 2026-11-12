import { describe, expect, it } from "vitest";

import { EditProfileSchema, OnboardSchema } from "../schemas";

const profile = {
  name: "Juan",
  whatsapp: "2984 123456",
  locationAddress: "Roca 123",
  city: "  Mi pueblo  ",
  province: "Río Negro",
};

describe("required account locality", () => {
  for (const [name, schema, extra] of [
    ["onboarding", OnboardSchema, { slug: "juan", photoPublicId: "own/photo" }],
    ["profile edit", EditProfileSchema, {}],
  ] as const) {
    it(`${name} trims free-text cities, including unlisted towns`, () => {
      expect(schema.parse({ ...profile, ...extra })).toMatchObject({
        city: "Mi pueblo",
        province: "Río Negro",
      });
    });
    it(`${name} requires both fields and rejects unknown provinces`, () => {
      for (const invalid of [
        { city: undefined },
        { province: undefined },
        { city: "  " },
        { province: "Bogotá" },
        { city: "x".repeat(121) },
      ]) {
        expect(
          schema.safeParse({ ...profile, ...extra, ...invalid }).success,
        ).toBe(false);
      }
    });
  }
});
