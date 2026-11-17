import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SignedUpload } from "../cloudinary-upload";
import { useSignedUpload } from "../use-signed-upload";

const { toast, shrinkImage, uploadSigned } = vi.hoisted(() => ({
  toast: { error: vi.fn() },
  shrinkImage: vi.fn(),
  uploadSigned: vi.fn(),
}));
vi.mock("@acme/ui/toast", () => ({ toast }));
vi.mock("../shrink-image", () => ({ shrinkImage }));
vi.mock("../cloudinary-upload", async (original) => ({
  ...(await original<typeof import("../cloudinary-upload")>()),
  uploadSigned,
}));

const MB = 1024 * 1024;
const file = (bytes: number, name = "a.jpg") =>
  new File([new Uint8Array(bytes)], name, { type: "image/jpeg" });
const SIGNED = { publicId: "p" } as SignedUpload;

const setup = () => {
  const onUploaded = vi.fn();
  const { result } = renderHook(() =>
    useSignedUpload({ sign: () => Promise.resolve(SIGNED), onUploaded }),
  );
  return { result, onUploaded };
};

describe("useSignedUpload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uploadSigned.mockResolvedValue("p");
  });

  it("uploads a heavy phone photo once the browser shrinks it", async () => {
    const small = file(MB, "small.jpg");
    shrinkImage.mockResolvedValue(small);
    const { result, onUploaded } = setup();

    expect(result.current.upload(file(30 * MB))).toBe(true);

    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith("p"));
    expect(uploadSigned).toHaveBeenCalledWith(small, SIGNED);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("refuses a photo it cannot shrink when it is over Cloudinary's 10 MB", async () => {
    const huge = file(11 * MB, "IMG.heic");
    shrinkImage.mockResolvedValue(huge);
    const { result } = setup();

    result.current.upload(huge);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "La foto pesa más de 10 MB. Elegí una más liviana.",
      ),
    );
    expect(uploadSigned).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });

  it("refuses a file that is not an image without uploading", () => {
    const { result } = setup();
    const pdf = new File(["x"], "a.pdf", { type: "application/pdf" });

    expect(result.current.upload(pdf)).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(
      "Elegí una imagen (JPG, PNG o WebP).",
    );
    expect(shrinkImage).not.toHaveBeenCalled();
  });
});
