import { describe, expect, it, vi } from "vitest";

import { shrinkImage } from "../shrink-image";

const photo = (name = "IMG_0001.png", type = "image/png") =>
  new File([new Uint8Array(10)], name, { type });

const decoded = (width: number, height: number) => ({
  width,
  height,
  close: vi.fn(),
});

describe("shrinkImage", () => {
  it("turns a high-resolution photo into a 2000 px JPEG before the upload", async () => {
    const bitmap = decoded(8000, 6000);
    const encode = vi.fn(() =>
      Promise.resolve(new Blob(["small"], { type: "image/jpeg" })),
    );

    const shrunk = await shrinkImage(photo(), {
      decode: () => Promise.resolve(bitmap),
      encode,
    });

    expect(encode).toHaveBeenCalledWith(bitmap, 2000, 1500);
    expect(shrunk.name).toBe("IMG_0001.jpg");
    expect(shrunk.type).toBe("image/jpeg");
    expect(shrunk.size).toBe(5);
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("keeps the side ratio of a portrait photo", async () => {
    const encode = vi.fn(() => Promise.resolve(new Blob(["x"])));
    await shrinkImage(photo(), {
      decode: () => Promise.resolve(decoded(3000, 4000)),
      encode,
    });
    expect(encode).toHaveBeenCalledWith(expect.anything(), 1500, 2000);
  });

  it("leaves a photo that is already small enough as it is", async () => {
    const file = photo();
    const encode = vi.fn();
    expect(
      await shrinkImage(file, {
        decode: () => Promise.resolve(decoded(1200, 900)),
        encode,
      }),
    ).toBe(file);
    expect(encode).not.toHaveBeenCalled();
  });

  it("uploads the original when the browser cannot read it (HEIC on desktop Chrome)", async () => {
    const file = photo("IMG_0002.heic", "image/heic");
    expect(
      await shrinkImage(file, {
        decode: () => Promise.reject(new Error("unsupported")),
        encode: vi.fn(),
      }),
    ).toBe(file);
  });

  it("uploads the original when encoding fails", async () => {
    const file = photo();
    expect(
      await shrinkImage(file, {
        decode: () => Promise.resolve(decoded(4000, 3000)),
        encode: () => Promise.reject(new Error("no canvas")),
      }),
    ).toBe(file);
  });
});
