import { afterEach, expect, it, vi } from "vitest";

import { createCloudinaryDepositProofs } from "../cloudinary-deposit-proofs";
import { signCloudinaryParams } from "../photo-upload";

const credentials = { cloudName: "cloud", apiKey: "key", apiSecret: "secret" };
const publicId = "test/deposit-proofs/account/booking/upload-id";
const timestamp = 123;
const setup = () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const proofs = createCloudinaryDepositProofs({
    folder: "test",
    credentials: () => credentials,
    now: () => timestamp,
    fetch,
  });
  return { fetch, proofs };
};

afterEach(() => vi.restoreAllMocks());

it("signs authenticated uploads without overwriting and authenticated destroys", async () => {
  const { fetch, proofs } = setup();
  fetch.mockResolvedValueOnce(Response.json({ public_id: publicId }));
  fetch.mockResolvedValueOnce(Response.json({ result: "ok" }));
  const bytes = Uint8Array.of(0xff, 0xd8, 0xff).buffer;

  expect(await proofs.upload(publicId, bytes, "image/jpeg")).toBeUndefined();
  expect(await proofs.destroy(publicId)).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [index, action, params] of [
    [
      0,
      "upload",
      {
        type: "authenticated",
        public_id: publicId,
        timestamp,
        overwrite: "false",
        invalidate: "true",
      },
    ],
    [
      1,
      "destroy",
      {
        type: "authenticated",
        public_id: publicId,
        timestamp,
        invalidate: "true",
      },
    ],
  ] as const) {
    const [url, init] = fetch.mock.calls[index] ?? [];
    expect(url).toBe(`https://api.cloudinary.com/v1_1/cloud/image/${action}`);
    expect(init).toMatchObject({
      method: "POST",
      signal: expect.any(AbortSignal),
    });
    const form = init?.body as FormData;
    for (const [key, expected] of Object.entries(params))
      expect(form.get(key)).toBe(String(expected));
    expect(form.get("signature")).toBe(
      signCloudinaryParams(params, credentials.apiSecret),
    );
    expect(form.get("api_key")).toBe(credentials.apiKey);
    expect(form.get("api_secret")).toBeNull();
    const file = form.get("file");
    if (action === "upload") {
      expect(file).toBeInstanceOf(Blob);
      expect(file).toMatchObject({
        type: "image/jpeg",
        size: bytes.byteLength,
      });
      expect(await (file as Blob).arrayBuffer()).toEqual(bytes);
    } else {
      expect(file).toBeNull();
    }
  }
});

it("does not report an unexpected asset as a successful upload", async () => {
  const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
  const { fetch, proofs } = setup();
  fetch.mockResolvedValueOnce(Response.json({ public_id: "unexpected" }));

  await expect(
    proofs.upload(publicId, new ArrayBuffer(5), "image/png"),
  ).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
    message: "No pudimos subir el comprobante. Probá de nuevo.",
  });
  expect(fetch).toHaveBeenCalledOnce();
  expect(errorLog).toHaveBeenCalledWith(
    "Cloudinary deposit proof upload returned an unexpected public ID",
  );
});

it("logs the Cloudinary status and error message without request secrets", async () => {
  const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
  const { fetch, proofs } = setup();
  fetch.mockImplementationOnce((_url, init) => {
    const form = init?.body as FormData;
    const signature = form.get("signature");
    if (typeof signature !== "string") throw new Error("Expected a signature");
    return Promise.resolve(
      Response.json(
        {
          error: {
            message: `Invalid signature ${signature}. Credentials: ${credentials.apiKey} ${credentials.apiSecret}. Payload: data:image/png;base64,cHJpdmF0ZQ==`,
          },
          file: "private-receipt-bytes",
        },
        { status: 401 },
      ),
    );
  });

  await expect(
    proofs.upload(publicId, new ArrayBuffer(5), "image/png"),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  expect(errorLog.mock.calls).toEqual([
    [
      "Cloudinary deposit proof upload failed",
      {
        status: 401,
        message:
          "Invalid signature [redacted]. Credentials: [redacted] [redacted]. Payload: [redacted]",
      },
    ],
  ]);
});

it("logs the HTTP status even when Cloudinary returns a non-JSON error", async () => {
  const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
  const { fetch, proofs } = setup();
  fetch.mockResolvedValueOnce(new Response("Upstream error", { status: 502 }));

  await expect(proofs.destroy(publicId)).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
  expect(errorLog).toHaveBeenCalledWith(
    "Cloudinary deposit proof destroy failed",
    { status: 502, kind: "invalid response" },
  );
});

it.each([
  [new DOMException("private timeout detail", "TimeoutError"), "timeout"],
  [new TypeError("private connection detail"), "network"],
])(
  "logs a safe failure kind without raw fetch errors (%s)",
  async (error, kind) => {
    const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
    const { fetch, proofs } = setup();
    fetch.mockRejectedValueOnce(error);

    await expect(proofs.destroy(publicId)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
    expect(errorLog.mock.calls).toEqual([
      ["Cloudinary deposit proof destroy failed", { status: undefined, kind }],
    ]);
  },
);
