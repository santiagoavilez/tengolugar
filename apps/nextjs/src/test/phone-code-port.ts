import { vi } from "vitest";

import type { PhoneCodePort } from "~/components/signup-phone-verification";

/** A `PhoneCodePort` for form tests; `required: false` matches the flag off. */
export const fakePhoneCodePort = (
  overrides: Partial<PhoneCodePort> = {},
): PhoneCodePort => ({
  required: false,
  unavailable: false,
  request: vi.fn().mockResolvedValue({ expiresAt: new Date() }),
  verify: vi.fn(),
  ...overrides,
});
