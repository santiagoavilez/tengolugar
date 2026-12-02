// @vitest-environment node
import { TRPCError } from "@trpc/server";
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "./route";

const api = vi.hoisted(() => ({
  checkClientDepositProofRateLimit: vi.fn(),
  openClientDepositProof: vi.fn(),
}));
vi.mock("@acme/api", () => api);

const token = "private-booking-token";
const request = (value?: string) =>
  GET(
    new Request(
      `https://localhost/api/deposit-proof/client${value ? `?token=${value}` : ""}`,
    ),
  );

beforeEach(() => vi.resetAllMocks());

it("streams the token's PDF as a private download without forwarding internal storage details", async () => {
  api.openClientDepositProof.mockResolvedValue({
    body: new Response("%PDF-1.7").body,
    contentType: "application/pdf",
  });
  const result = await request(token);
  expect(result.status).toBe(200);
  expect(await result.text()).toBe("%PDF-1.7");
  expect(result.headers.get("Content-Type")).toBe("application/pdf");
  expect(result.headers.get("Content-Disposition")).toMatch(/^attachment/);
  expect(result.headers.get("Cache-Control")).toBe("private, no-store");
  expect(result.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(result.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(result.headers.get("Location")).toBeNull();
  expect(api.openClientDepositProof).toHaveBeenCalledExactlyOnceWith(token);
});

it("serves 404 for malformed, unknown, or receipt-less tokens", async () => {
  expect((await request()).status).toBe(404);
  expect((await request("invalid")).status).toBe(404);
  expect(api.openClientDepositProof).not.toHaveBeenCalled();
  api.openClientDepositProof.mockRejectedValue(
    new TRPCError({ code: "NOT_FOUND" }),
  );
  expect((await request(token)).status).toBe(404);
});

it("enforces the read rate limit before token lookup", async () => {
  api.checkClientDepositProofRateLimit.mockRejectedValue(
    new TRPCError({ code: "TOO_MANY_REQUESTS" }),
  );
  expect((await request(token)).status).toBe(429);
  expect(api.openClientDepositProof).not.toHaveBeenCalled();
});
