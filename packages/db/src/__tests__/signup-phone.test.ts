import { getTableConfig } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";

import { SignupPhoneCode, SignupPhoneProof, TrialPhone } from "../schema";
import {
  SignupRequestPhoneCodeSchema,
  SignupVerifyPhoneCodeSchema,
  UpdateProfileSchema,
} from "../schemas";

it("normalizes signup input and rejects invalid codes and phone numbers", () => {
  expect(
    SignupRequestPhoneCodeSchema.parse({
      whatsapp: "2984 123456",
      clerkUserId: "forged",
    }),
  ).toEqual({ whatsapp: "5492984123456" });
  expect(
    SignupRequestPhoneCodeSchema.safeParse({ whatsapp: "123" }).success,
  ).toBe(false);
  expect(
    SignupVerifyPhoneCodeSchema.safeParse({
      whatsapp: "2984123456",
      code: "12345",
    }).success,
  ).toBe(false);
  expect(
    SignupVerifyPhoneCodeSchema.parse({
      whatsapp: "2984123456",
      code: "123456",
    }).code,
  ).toBe("123456");
  expect(UpdateProfileSchema.parse({ whatsapp: "5491112345678" })).toEqual({});
});

it("keeps trial claims independent from accounts and signup proofs owned by Clerk users", () => {
  expect(getTableConfig(TrialPhone).foreignKeys).toHaveLength(0);
  expect(
    getTableConfig(TrialPhone).columns.map((column) => column.name),
  ).toEqual(["phone", "createdAt"]);
  for (const table of [SignupPhoneCode, SignupPhoneProof]) {
    const config = getTableConfig(table);
    expect(config.foreignKeys).toHaveLength(0);
    expect(config.columns.map((column) => column.name)).toContain(
      "clerkUserId",
    );
    expect(config.columns.map((column) => column.name)).not.toContain(
      "accountId",
    );
  }
});
