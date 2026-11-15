import { describe, expect, it } from "vitest";

import { photoUrl } from "../cloudinary";

describe("photoUrl", () => {
  it("builds a face-centred, auto-format, auto-quality delivery URL", () => {
    expect(
      photoUrl({
        cloudName: "demo",
        publicId: "dev/professionals/user_1/abc",
        size: 96,
      }),
    ).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,g_face,w_96,h_96,f_auto,q_auto/dev/professionals/user_1/abc",
    );
  });

  it("asks for a fixed format when the consumer cannot negotiate one", () => {
    expect(
      photoUrl({
        cloudName: "demo",
        publicId: "abc",
        size: 480,
        format: "jpg",
      }),
    ).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,g_face,w_480,h_480,f_jpg,q_auto/abc",
    );
  });
});
