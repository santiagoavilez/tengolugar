import { expect, it, vi } from "vitest";

import { createCloudinaryDepositProofs } from "../cloudinary-deposit-proofs";
import { signCloudinaryParams } from "../photo-upload";

const credentials = { cloudName: "cloud", apiKey: "key", apiSecret: "secret" };
const publicId = "test/deposit-proofs/account/booking";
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

it("signs authenticated upload and destroy requests for one deterministic ID", async () => {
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
        overwrite: "true",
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
  const { fetch, proofs } = setup();
  fetch.mockResolvedValueOnce(Response.json({ public_id: "unexpected" }));

  await expect(
    proofs.upload(publicId, new ArrayBuffer(5), "image/png"),
  ).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
    message: "No pudimos subir el comprobante. Probá de nuevo.",
  });
  expect(fetch).toHaveBeenCalledOnce();
});
