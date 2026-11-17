import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PhotoUpload } from "../_components/photo-upload";

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@acme/ui/toast", () => ({ toast }));

const signed = {
  cloudName: "demo",
  apiKey: "key_1",
  timestamp: 1700000000,
  allowedFormats: "jpg,png",
  transformation: "c_limit,h_2000,w_2000",
  assetFolder: "dev/professionals/user_1",
  publicId: "dev/professionals/user_1/abc",
  signature: "sig",
};

const file = (type = "image/png", size = 1000) =>
  new File([new Uint8Array(size)], "foto.png", { type });

const setup = (props: Partial<Parameters<typeof PhotoUpload>[0]> = {}) => {
  const signUpload = vi.fn().mockResolvedValue(signed);
  const onUploaded = vi.fn();
  render(
    <PhotoUpload
      publicId={null}
      cloudName="demo"
      signUpload={signUpload}
      onUploaded={onUploaded}
      {...props}
    />,
  );
  const pick = (f: File) =>
    fireEvent.change(screen.getByLabelText(/subí tu foto/i), {
      target: { files: [f] },
    });
  return { signUpload, onUploaded, pick };
};

describe("photo upload", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });

  it("uploads the signed params straight to Cloudinary and reports the public id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ public_id: signed.publicId }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { onUploaded, pick } = setup();

    pick(file());

    await waitFor(() =>
      expect(onUploaded).toHaveBeenCalledWith(signed.publicId),
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.cloudinary.com/v1_1/demo/image/upload");
    const body = init.body as FormData;
    expect(body.get("api_key")).toBe("key_1");
    expect(body.get("timestamp")).toBe("1700000000");
    expect(body.get("signature")).toBe("sig");
    expect(body.get("public_id")).toBe(signed.publicId);
    expect(body.get("allowed_formats")).toBe("jpg,png");
    expect(body.get("asset_folder")).toBe("dev/professionals/user_1");
    expect(body.get("file")).toBeInstanceOf(File);
    expect(screen.getByAltText(/tu foto/i)).toHaveAttribute(
      "src",
      "blob:preview",
    );
  });

  it("rejects a non-image, or one it cannot shrink over 10 MB, before any request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { signUpload, pick } = setup();

    pick(file("application/pdf"));
    // jsdom cannot decode images: the original goes on, as with HEIC on Chrome.
    pick(file("image/png", 10 * 1024 * 1024 + 1));

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(signUpload).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("toasts the failure and lets the user retry the same file", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ public_id: signed.publicId }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const { onUploaded, pick } = setup();

    pick(file());
    fireEvent.click(await screen.findByRole("button", { name: /reintentar/i }));

    await waitFor(() =>
      expect(onUploaded).toHaveBeenCalledWith(signed.publicId),
    );
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("blocks a second pick while the first one is uploading", async () => {
    let finish: (value: unknown) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => (finish = resolve))),
    );
    const { pick } = setup();

    pick(file());

    await waitFor(() =>
      expect(screen.getByLabelText(/subí tu foto/i)).toBeDisabled(),
    );
    finish({
      ok: true,
      json: () => Promise.resolve({ public_id: signed.publicId }),
    });
    await waitFor(() =>
      expect(screen.getByLabelText(/subí tu foto/i)).toBeEnabled(),
    );
  });

  it("blocks picking while the parent says it is busy", () => {
    setup({ disabled: true });

    expect(screen.getByLabelText(/subí tu foto/i)).toBeDisabled();
  });

  it("shows the stored photo from the CDN and a form error", () => {
    setup({
      publicId: "dev/professionals/user_1/abc",
      error: "Subí tu foto",
    });

    expect(screen.getByAltText(/tu foto/i)).toHaveAttribute(
      "src",
      expect.stringContaining(
        "res.cloudinary.com/demo/image/upload/c_fill,g_face",
      ),
    );
    expect(screen.getByText("Subí tu foto")).toBeInTheDocument();
  });
});
