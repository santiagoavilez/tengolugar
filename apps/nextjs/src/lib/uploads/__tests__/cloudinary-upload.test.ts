import { describe, expect, it, vi } from "vitest";

import type { SignedUpload } from "../cloudinary-upload";
import { imageProblem, uploadSigned } from "../cloudinary-upload";

const SIGNED: SignedUpload = {
  cloudName: "demo",
  apiKey: "key_1",
  timestamp: 1700000000,
  allowedFormats: "jpg,png",
  transformation: "c_limit,h_2000,w_2000",
  assetFolder: "dev/professionals/u/gallery",
  publicId: "dev/professionals/u/gallery/abc",
  signature: "sig",
};

const image = (bytes = 10, type = "image/png") =>
  new File([new Uint8Array(bytes)], "a.png", { type });

describe("imageProblem", () => {
  it("accepts an image up to the 10 MB Cloudinary takes on the free plan", () => {
    expect(imageProblem(image())).toBeNull();
    expect(imageProblem(image(10 * 1024 * 1024))).toBeNull();
  });

  it("refuses other files and heavier images, in Spanish", () => {
    expect(imageProblem(image(10, "application/pdf"))).toBe(
      "Elegí una imagen (JPG, PNG o WebP).",
    );
    expect(imageProblem(image(10 * 1024 * 1024 + 1))).toBe(
      "La foto pesa más de 10 MB. Elegí una más liviana.",
    );
  });
});

describe("uploadSigned", () => {
  it("posts the file with exactly the signed params and returns the public id", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ public_id: SIGNED.publicId })),
      );
    const file = image();

    await expect(uploadSigned(file, SIGNED, fetchImpl)).resolves.toBe(
      SIGNED.publicId,
    );

    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.cloudinary.com/v1_1/demo/image/upload");
    expect(init.method).toBe("POST");
    const body = init.body as FormData;
    expect(Object.fromEntries(body.entries())).toEqual({
      file: expect.any(File),
      api_key: "key_1",
      timestamp: "1700000000",
      signature: "sig",
      public_id: SIGNED.publicId,
      allowed_formats: "jpg,png",
      transformation: "c_limit,h_2000,w_2000",
      asset_folder: SIGNED.assetFolder,
    });
  });

  it("fails when Cloudinary refuses the upload", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response("nope", { status: 400 }));
    await expect(uploadSigned(image(), SIGNED, fetchImpl)).rejects.toThrow(
      "Cloudinary upload failed: 400",
    );
  });
});
