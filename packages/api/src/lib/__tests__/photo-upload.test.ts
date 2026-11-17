import { describe, expect, it, vi } from "vitest";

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

  it("signs an image-only upload into a kind folder under the caller's prefix", () => {
    const signed = uploads.sign("user_1", "avatar");
    expect(signed).toEqual({
      cloudName: "demo",
      apiKey: "key_1",
      timestamp: 1700000000,
      allowedFormats: "jpg,jpeg,png,webp,heic",
      transformation: "c_limit,h_2000,w_2000",
      assetFolder: "dev/professionals/user_1/avatar",
      publicId: "dev/professionals/user_1/avatar/0123abcd",
      signature: expect.any(String),
    });
    expect(uploads.sign("user_1", "gallery")).toMatchObject({
      assetFolder: "dev/professionals/user_1/gallery",
      publicId: "dev/professionals/user_1/gallery/0123abcd",
    });
  });

  it("signs a size cap Cloudinary applies before storing, so the browser cannot drop it", () => {
    const signed = uploads.sign("user_1", "gallery");
    expect(signed.signature).toBe(
      signCloudinaryParams(
        {
          allowed_formats: signed.allowedFormats,
          asset_folder: signed.assetFolder,
          public_id: signed.publicId,
          timestamp: signed.timestamp,
          transformation: "c_limit,h_2000,w_2000",
        },
        "s3cret",
      ),
    );
  });

  it("falls back to the dev folder when none is configured", () => {
    const blank = createPhotoUploads({
      folder: " ",
      credentials: () => ({ cloudName: "c", apiKey: "k", apiSecret: "s" }),
    });
    expect(blank.prefixFor("user_1")).toBe("dev/professionals/user_1/");
  });

  it("never leaks the secret", () => {
    expect(JSON.stringify(uploads.sign("user_1", "avatar"))).not.toContain(
      "s3cret",
    );
  });
});

describe("destroy", () => {
  const withFetch = (response: { ok: boolean; result?: string }) => {
    const fetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ result: response.result }), {
          status: response.ok ? 200 : 500,
        }),
      ),
    );
    const uploads = createPhotoUploads({
      folder: "dev",
      credentials: () => ({
        cloudName: "demo",
        apiKey: "key_1",
        apiSecret: "s3cret",
      }),
      now: () => 1700000000,
      fetch,
    });
    return { uploads, fetch };
  };

  it("posts a signed destroy that also purges the CDN copy", async () => {
    const { uploads, fetch } = withFetch({ ok: true, result: "ok" });

    await uploads.destroy("dev/professionals/user_1/old");

    const [url, init] = fetch.mock.calls[0] as unknown as [
      string,
      { method: string; body: FormData },
    ];
    expect(url).toBe("https://api.cloudinary.com/v1_1/demo/image/destroy");
    expect(init.method).toBe("POST");
    expect(Object.fromEntries(init.body.entries())).toEqual({
      public_id: "dev/professionals/user_1/old",
      invalidate: "true",
      timestamp: "1700000000",
      api_key: "key_1",
      signature: signCloudinaryParams(
        {
          invalidate: "true",
          public_id: "dev/professionals/user_1/old",
          timestamp: 1700000000,
        },
        "s3cret",
      ),
    });
  });

  it("treats an already deleted photo as done", async () => {
    const { uploads } = withFetch({ ok: true, result: "not found" });

    await expect(uploads.destroy("x")).resolves.toBeUndefined();
  });

  it.each([
    { ok: false, result: undefined },
    { ok: true, result: "error" },
  ])("throws when Cloudinary does not confirm (%j)", async (response) => {
    const { uploads } = withFetch(response);

    await expect(uploads.destroy("x")).rejects.toThrow();
  });

  it("gives up when Cloudinary does not answer in time", async () => {
    // Never answers; only the abort signal can end the request.
    const fetch = vi.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) =>
          init.signal.addEventListener("abort", () =>
            reject(init.signal.reason as Error),
          ),
        ),
    );
    const uploads = createPhotoUploads({
      credentials: () => ({ cloudName: "c", apiKey: "k", apiSecret: "s" }),
      fetch: fetch as unknown as typeof globalThis.fetch,
      destroyTimeoutMs: 20,
    });

    await expect(uploads.destroy("x")).rejects.toMatchObject({
      name: "TimeoutError",
    });
  });
});
