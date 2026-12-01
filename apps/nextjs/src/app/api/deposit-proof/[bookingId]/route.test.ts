// @vitest-environment node
import { TRPCError } from "@trpc/server";
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "./route";

const { createTRPCClerkContext, openDepositProof } = vi.hoisted(() => ({
  createTRPCClerkContext: vi.fn(),
  openDepositProof: vi.fn(),
}));
vi.mock("@acme/api", () => ({ createTRPCClerkContext, openDepositProof }));

const bookingId = "123e4567-e89b-42d3-a456-426614174000";
const revision = "a".repeat(32);
const get = (query: string) =>
  GET(new Request(`http://localhost/api/deposit-proof/${bookingId}${query}`), {
    params: Promise.resolve({ bookingId }),
  });

beforeEach(() => {
  vi.resetAllMocks();
  createTRPCClerkContext.mockResolvedValue({ auth: { userId: "owner" } });
});

it("serves only the receipt revision the card asked for", async () => {
  openDepositProof.mockResolvedValue({
    body: new Response("receipt").body,
    contentType: "image/png",
  });

  const response = await get(`?revision=${revision}`);

  expect(response.status).toBe(200);
  await expect(response.text()).resolves.toBe("receipt");
  expect(openDepositProof).toHaveBeenCalledExactlyOnceWith(
    { auth: { userId: "owner" } },
    bookingId,
    revision,
  );
});

it("answers 404 when the receipt was replaced or the revision is missing", async () => {
  openDepositProof.mockRejectedValue(
    new TRPCError({ code: "NOT_FOUND", message: "x" }),
  );
  expect((await get(`?revision=${revision}`)).status).toBe(404);

  openDepositProof.mockRejectedValue(
    new TRPCError({ code: "BAD_REQUEST", message: "x" }),
  );
  expect((await get("")).status).toBe(404);
  expect(openDepositProof).toHaveBeenLastCalledWith(
    { auth: { userId: "owner" } },
    bookingId,
    "",
  );
});
