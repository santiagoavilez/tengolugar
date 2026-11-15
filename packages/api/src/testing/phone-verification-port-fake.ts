import { vi } from "vitest";

export const verifiedPhonePort = () => ({
  isVerified: vi.fn().mockResolvedValue(true),
  requestCode: vi
    .fn()
    .mockResolvedValue({ expiresAt: new Date("2026-11-15T12:10:00Z") }),
  verifyCode: vi
    .fn()
    .mockResolvedValue({
      proofToken: "p".repeat(43),
      expiresAt: new Date("2027-02-13T12:00:00Z"),
    }),
});
