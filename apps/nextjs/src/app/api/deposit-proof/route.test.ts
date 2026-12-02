// @vitest-environment node
import { TRPCError } from "@trpc/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { POST } from "./route";

const { checkDepositProofRateLimit, uploadDepositProof } = vi.hoisted(() => ({
  checkDepositProofRateLimit: vi.fn(),
  uploadDepositProof: vi.fn(),
}));
vi.mock("@acme/api", () => ({
  checkDepositProofRateLimit,
  uploadDepositProof,
}));

const token = "private-booking-token";
const file = new Blob(["bytes"], { type: "image/jpeg" });
const request = (fields: Record<string, Blob | string> = { token, file }) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return new Request("http://localhost/api/deposit-proof", {
    method: "POST",
    body,
    headers: { "content-length": "1024", "x-forwarded-for": "192.0.2.1" },
  });
};

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

it("rate-limits first, forwards only token and file, and returns no private metadata", async () => {
  uploadDepositProof.mockResolvedValue({ ok: true });
  const req = request({
    token,
    file,
    public_id: "untrusted",
    accountId: "untrusted",
  });

  const response = await POST(req);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect(checkDepositProofRateLimit).toHaveBeenCalledExactlyOnceWith(
    req.headers,
  );
  expect(uploadDepositProof).toHaveBeenCalledExactlyOnceWith(
    token,
    expect.any(Blob),
  );
  expect(uploadDepositProof.mock.calls[0]?.[1]).toMatchObject({
    size: file.size,
    type: file.type,
  });
  expect(checkDepositProofRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
    uploadDepositProof.mock.invocationCallOrder[0] ?? 0,
  );
});

it("does not parse or upload if the rate limit rejects", async () => {
  checkDepositProofRateLimit.mockRejectedValue(
    new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Demasiados intentos.",
    }),
  );
  const req = request();
  const parse = vi.spyOn(req, "formData");

  const response = await POST(req);

  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({ message: "Demasiados intentos." });
  expect(checkDepositProofRateLimit).toHaveBeenCalledExactlyOnceWith(
    req.headers,
  );
  expect(parse).not.toHaveBeenCalled();
  expect(uploadDepositProof).not.toHaveBeenCalled();
});

it.each([String(4 * 1024 * 1024 + 64 * 1024 + 1), "invalid"])(
  "rejects an oversized or invalid Content-Length (%s) before reading",
  async (length) => {
    const req = request();
    req.headers.set("content-length", length);
    const parse = vi.spyOn(req, "formData");

    const response = await POST(req);

    expect(response.status).toBe(413);
    expect(parse).not.toHaveBeenCalled();
    expect(uploadDepositProof).not.toHaveBeenCalled();
  },
);

it("accepts valid multipart without Content-Length", async () => {
  const req = request();
  req.headers.delete("content-length");
  uploadDepositProof.mockResolvedValue({ ok: true });
  expect((await POST(req)).status).toBe(200);
  expect(uploadDepositProof).toHaveBeenCalledExactlyOnceWith(
    token,
    expect.any(Blob),
  );
});

it.each([null, "10"])(
  "stops reading and cancels oversized bodies even when the header is %s",
  async (length) => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4 * 1024 * 1024 + 64 * 1024 + 1));
      },
      cancel,
    });
    const init = {
      method: "POST",
      body,
      duplex: "half",
      headers: {
        "content-type": "multipart/form-data; boundary=demo",
        ...(length ? { "content-length": length } : {}),
      },
    };
    const response = await POST(
      new Request("http://localhost/api/deposit-proof", init),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      message: "El comprobante no puede superar los 4 MB.",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(uploadDepositProof).not.toHaveBeenCalled();
  },
);

it("rejects a file over 4 MiB despite fitting in the multipart budget", async () => {
  const req = request({
    token,
    file: new Blob([new Uint8Array(4 * 1024 * 1024 + 1)]),
  });
  expect((await POST(req)).status).toBe(413);
  expect(uploadDepositProof).not.toHaveBeenCalled();
});

it("allows multipart overhead at the request size limit", async () => {
  const req = request();
  req.headers.set("content-length", String(4 * 1024 * 1024 + 64 * 1024));
  uploadDepositProof.mockResolvedValue({ ok: true });

  const response = await POST(req);

  expect(response.status).toBe(200);
  expect(uploadDepositProof).toHaveBeenCalledOnce();
});

const invalidFields: Record<string, Blob | string>[] = [
  { token: "short", file },
  { token },
  { token, file: "not a file" },
];
it.each(invalidFields)(
  "rejects missing or malformed multipart fields (%s)",
  async (fields) => {
    const req = request(fields);
    const response = await POST(req);

    expect(response.status).toBe(400);
    expect(await response.json()).toHaveProperty("message");
    expect(checkDepositProofRateLimit).toHaveBeenCalledExactlyOnceWith(
      req.headers,
    );
    expect(uploadDepositProof).not.toHaveBeenCalled();
  },
);

it("maps a lost booking hold without logging an unexpected error", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  uploadDepositProof.mockRejectedValueOnce(
    new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Este turno ya no admite comprobantes.",
    }),
  );
  const response = await POST(request());
  expect(response.status).toBe(412);
  expect(await response.json()).toEqual({
    message: "Este turno ya no admite comprobantes.",
  });
  expect(uploadDepositProof).toHaveBeenCalledExactlyOnceWith(
    token,
    expect.any(Blob),
  );
  expect(log).not.toHaveBeenCalled();
});

it("logs an unexpected error without the booking token or request body", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  uploadDepositProof.mockRejectedValueOnce(new Error(`${token}: bytes`));
  const failed = await POST(request());
  expect(failed.status).toBe(500);
  expect(await failed.json()).toEqual({
    message: "No pudimos subir el comprobante. Probá de nuevo.",
  });
  expect(log).toHaveBeenCalledExactlyOnceWith(
    "deposit-proof: unexpected upload failure",
  );
});
