// @vitest-environment node
import { TRPCError } from "@trpc/server";
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "./route";

const api = vi.hoisted(() => ({
  createTRPCClerkContext: vi.fn(),
  openDepositProof: vi.fn(),
}));
vi.mock("@acme/api", () => api);

const bookingId = "123e4567-e89b-42d3-a456-426614174000";
const request = () =>
  GET(new Request("http://localhost/api/deposit-proof/" + bookingId), {
    params: Promise.resolve({ bookingId }),
  });
const session = { auth: { userId: "owner" } };

beforeEach(() => {
  vi.resetAllMocks();
  api.createTRPCClerkContext.mockResolvedValue(session);
});

it("delivers only the private stream and its image content type", async () => {
  const image = new Response(Uint8Array.of(1, 2, 3));
  api.openDepositProof.mockResolvedValue({
    body: image.body,
    contentType: "image/png",
  });

  const res = await request();

  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toBe("image/png");
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(
    Uint8Array.of(1, 2, 3),
  );
  expect(api.openDepositProof).toHaveBeenCalledWith(session, bookingId);
});

it("downloads a private PDF as an attachment behind the Clerk session", async () => {
  api.openDepositProof.mockResolvedValue({
    body: new Response("%PDF-1.7").body,
    contentType: "application/pdf",
  });
  const res = await request();
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Disposition")).toMatch(/^attachment/);
  expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(api.openDepositProof).toHaveBeenCalledExactlyOnceWith(
    session,
    bookingId,
  );
});

it.each([
  ["UNAUTHORIZED", 401],
  ["NOT_FOUND", 404],
  ["PRECONDITION_FAILED", 404],
  ["BAD_REQUEST", 404],
  ["BAD_GATEWAY", 502],
] as const)(
  "returns %s as %s without caching or exposing provider details",
  async (code, status) => {
    api.openDepositProof.mockRejectedValue(
      new TRPCError({ code, message: "private detail" }),
    );

    const res = await request();

    expect(res.status).toBe(status);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.text()).toBe("");
  },
);
