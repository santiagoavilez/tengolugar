import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GalleryContainer } from "../_components/gallery/gallery-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  list: vi.fn(),
  signUpload: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  replace: vi.fn(),
  uploadSigned: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));
vi.mock("~/lib/uploads/cloudinary-upload", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  uploadSigned: api.uploadSigned,
}));
vi.mock("~/env", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: undefined,
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo",
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
      },
    },
    gallery: {
      pathFilter: () => ({ queryKey: ["gallery"] }),
      list: {
        queryOptions: (_input: undefined, o: object) => ({
          queryKey: ["gallery", "list"],
          queryFn: api.list,
          ...o,
        }),
      },
      signUpload: {
        mutationOptions: () => ({ mutationFn: api.signUpload }),
      },
      add: { mutationOptions: (o: object) => ({ mutationFn: api.add, ...o }) },
      remove: {
        mutationOptions: (o: object) => ({ mutationFn: api.remove, ...o }),
      },
    },
  }),
}));

const signed = {
  cloudName: "demo",
  apiKey: "key_1",
  timestamp: 1700000000,
  allowedFormats: "jpg,png",
  transformation: "c_limit,h_2000,w_2000",
  assetFolder: "dev/professionals/user_1/gallery",
  publicId: "dev/professionals/user_1/gallery/new",
  signature: "sig",
};

const photos = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, publicId: `g/${i}` }));

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <GalleryContainer />
    </QueryClientProvider>,
  );

const pick = () =>
  fireEvent.change(screen.getByLabelText("Agregar foto"), {
    target: {
      files: [new File([new Uint8Array(10)], "f.png", { type: "image/png" })],
    },
  });

describe("gallery container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.me.mockResolvedValue({
      account: {},
      professional: {},
      isDemo: false,
      plan: "pro",
    });
    api.signUpload.mockResolvedValue(signed);
    api.uploadSigned.mockResolvedValue(signed.publicId);
  });

  it("lists the photos with the counter", async () => {
    api.list.mockResolvedValue(photos(2));
    wrap();

    expect(await screen.findByText("2 de 12")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Mi página", current: "page" }),
    ).toHaveAttribute("href", "/agenda/pagina");
    expect(
      screen
        .getAllByRole("link", { name: "Mi página" })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/agenda/pagina", "/agenda/pagina"]);
    expect(screen.getAllByRole("button", { name: "Borrar foto" })).toHaveLength(
      2,
    );
  });

  it("shows the empty state without photos", async () => {
    api.list.mockResolvedValue([]);
    wrap();

    expect(
      await screen.findByText(
        "Todavía no subiste fotos. Mostrá tus mejores trabajos.",
      ),
    ).toBeInTheDocument();
  });

  it("adds an uploaded photo and shows it after the refresh", async () => {
    api.list.mockResolvedValueOnce(photos(1)).mockResolvedValue(photos(2));
    api.add.mockResolvedValue({ id: "p1", publicId: signed.publicId });
    wrap();

    await screen.findByText("1 de 12");
    pick();

    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith(
        { publicId: signed.publicId },
        expect.anything(),
      ),
    );
    expect(await screen.findByText("2 de 12")).toBeInTheDocument();
    expect(api.toast.success).toHaveBeenCalledWith("Foto agregada");
  });

  it("removes a photo by id and shows the refreshed list", async () => {
    api.list.mockResolvedValueOnce(photos(2)).mockResolvedValue(photos(1));
    api.remove.mockResolvedValue(undefined);
    wrap();

    const [first] = await screen.findAllByRole("button", {
      name: "Borrar foto",
    });
    if (!first) throw new Error("no delete button");
    fireEvent.click(first);

    await waitFor(() =>
      expect(api.remove).toHaveBeenCalledWith({ id: "p0" }, expect.anything()),
    );
    expect(await screen.findByText("1 de 12")).toBeInTheDocument();
  });

  it("uses the plan's limit: Básico hides the upload control at 6", async () => {
    api.me.mockResolvedValue({
      account: {},
      professional: {},
      isDemo: false,
      plan: "basico",
    });
    api.list.mockResolvedValue(photos(6));
    wrap();
    expect(await screen.findByText("6 de 6")).toBeInTheDocument();
    expect(screen.queryByLabelText("Agregar foto")).toBeNull();
  });

  it("hides the upload control at 12 photos", async () => {
    api.list.mockResolvedValue(photos(12));
    wrap();

    expect(await screen.findByText("12 de 12")).toBeInTheDocument();
    expect(screen.queryByLabelText("Agregar foto")).toBeNull();
  });

  it("uploads with the gallery signature and offers a retry when the upload fails", async () => {
    api.list.mockResolvedValue(photos(0));
    api.uploadSigned.mockRejectedValueOnce(new Error("network"));
    api.add.mockResolvedValue({ id: "p0", publicId: signed.publicId });
    wrap();

    await screen.findByText(/Todavía no subiste fotos/);
    pick();

    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith(
        { publicId: signed.publicId },
        expect.anything(),
      ),
    );
    expect(api.uploadSigned).toHaveBeenCalledWith(expect.any(File), signed);
  });

  it("shows the Spanish error when adding fails", async () => {
    api.list.mockResolvedValue(photos(11));
    api.add.mockRejectedValue(
      new Error("Llegaste al máximo de 12 fotos. Borrá una para subir otra."),
    );
    wrap();

    await screen.findByText("11 de 12");
    pick();

    await waitFor(() =>
      expect(api.toast.error).toHaveBeenCalledWith(
        "Llegaste al máximo de 12 fotos. Borrá una para subir otra.",
      ),
    );
  });

  it("shows an error when the photos cannot be loaded", async () => {
    api.list.mockRejectedValue(new Error("boom"));
    wrap();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tus fotos",
    );
  });
});
