import { describe, expect, it } from "vitest";

import { createPhotoUploads, signCloudinaryParams } from "../photo-upload";

describe("signCloudinaryParams", () => {
  it("signs the sorted params plus the secret with SHA-1 (known vector)", () => {
    // Key order must not matter: Cloudinary sorts alphabetically.
    expect(
      signCloudinaryParams(
        {
          timestamp: 1700000000,
          public_id: "dev/professionals/user_1/abc",
          allowed_formats: "jpg,png",
        },
        "s3cret",
      ),
    ).toBe("a549406ebca5f2ef8f9168dcfd37191a09c93b54");
  });
});

describe("createPhotoUploads", () => {
  const uploads = createPhotoUploads({
    folder: "dev",
    credentials: () => ({
      cloudName: "demo",
      apiKey: "key_1",
      apiSecret: "s3cret",
    }),
    now: () => 1700000000,
    randomId: () => "0123abcd",
  });

  it("scopes the folder prefix to the Clerk user", () => {
    expect(uploads.prefixFor("user_1")).toBe("dev/professionals/user_1/");
  });

  it("signs an image-only upload under the caller's prefix", () => {
    expect(uploads.sign("user_1")).toEqual({
      cloudName: "demo",
      apiKey: "key_1",
      timestamp: 1700000000,
      allowedFormats: "jpg,jpeg,png,webp,heic",
      assetFolder: "dev/professionals/user_1",
      publicId: "dev/professionals/user_1/0123abcd",
      signature: "a9e168ebc418748fc1367cd0d871b43fb2acd497",
    });
  });

  it("falls back to the dev folder when none is configured", () => {
    const blank = createPhotoUploads({
      folder: " ",
      credentials: () => ({ cloudName: "c", apiKey: "k", apiSecret: "s" }),
    });
    expect(blank.prefixFor("user_1")).toBe("dev/professionals/user_1/");
  });

  it("never leaks the secret", () => {
    expect(JSON.stringify(uploads.sign("user_1"))).not.toContain("s3cret");
  });
});
