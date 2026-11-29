import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProfileContainer } from "../_components/profile-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  replace: vi.fn(),
  sign: vi.fn(),
  updatePhoto: vi.fn(),
  editProfile: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("~/env", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: undefined,
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo",
  },
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      phoneCodeRequired: {
        queryOptions: () => ({
          queryKey: ["account", "phoneCodeRequired"],
          queryFn: () => false,
        }),
      },
      requestPhoneCode: { mutationOptions: () => ({ mutationFn: vi.fn() }) },
      verifyPhoneCode: { mutationOptions: () => ({ mutationFn: vi.fn() }) },
      me: {
        queryOptions: () => ({ queryKey: ["me"], queryFn: api.me }),
        queryKey: () => ["me"],
      },
      signPhotoUpload: {
        mutationOptions: () => ({ mutationFn: api.sign }),
      },
      updatePhoto: {
        mutationOptions: (opts: object) => ({
          mutationFn: api.updatePhoto,
          ...opts,
        }),
      },
      editProfile: {
        mutationOptions: (opts: object) => ({
          mutationFn: api.editProfile,
          ...opts,
        }),
      },
    },
  }),
}));

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ProfileContainer />
    </QueryClientProvider>,
  );

describe("profile container", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows the summary under Perfil when the account exists", async () => {
    api.me.mockResolvedValue({
      account: {
        name: "Juan",
        locationName: null,
        locationAddress: "Roca 123",
        city: "General Roca",
        province: "Río Negro",
      },
      professional: {
        name: "Juan",
        slug: "juan",
        whatsapp: "5492984123456",
        photoPublicId: "dev/professionals/user_1/abc",
        bio: null,
      },
    });
    wrap();

    expect(await screen.findByText("tengolugar.com/juan")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Perfil" })).toBeInTheDocument();
    expect(screen.getByText("Atendés en tu domicilio")).toBeInTheDocument();
    expect(screen.getByAltText("Foto de Juan")).toBeInTheDocument();
    // The profile keeps its URL but belongs to Mi página.
    expect(
      screen.getByRole("link", { name: "Mi página", current: "page" }),
    ).toHaveAttribute("href", "/agenda/pagina");
    expect(
      screen
        .getAllByRole("link", { name: "Mi página" })
        .map((l) => l.getAttribute("href")),
    ).toEqual(["/agenda/pagina", "/agenda/pagina"]);
  });

  describe("editing", () => {
    const barber = {
      account: {
        name: "Juan",
        locationName: "Barbería Centro",
        locationAddress: "Roca 123",
        city: "General Roca",
        province: "Río Negro",
      },
      professional: {
        name: "Juan",
        slug: "juan",
        whatsapp: "5492984123456",
        photoPublicId: "dev/professionals/user_1/old",
        bio: "Cortes clásicos",
        depositAmount: 5000,
        transferAlias: "juan.turnos",
      },
    };
    // Restored even when a test fails midway, so no stub leaks into the next test.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- static functions, restored as-is
    const { createObjectURL, revokeObjectURL } = URL;
    afterEach(() => {
      // Unmount first: the picker revokes its preview URL on unmount.
      cleanup();
      vi.unstubAllGlobals();
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
    });

    /** Browser upload to Cloudinary succeeds with the public id `.../new`. */
    const stubUpload = () => {
      URL.createObjectURL = vi.fn(() => "blob:preview");
      URL.revokeObjectURL = vi.fn();
      api.sign.mockResolvedValue({
        cloudName: "demo",
        apiKey: "k",
        timestamp: 1,
        allowedFormats: "jpg",
        transformation: "c_limit,h_2000,w_2000",
        assetFolder: "dev/professionals/user_1",
        publicId: "dev/professionals/user_1/new",
        signature: "s",
      });
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          json: () =>
            Promise.resolve({ public_id: "dev/professionals/user_1/new" }),
        }),
      );
    };
    const openEditor = async () => {
      api.me.mockResolvedValue(barber);
      wrap();
      fireEvent.click(
        await screen.findByRole("button", { name: "Editar perfil" }),
      );
    };

    it("prefills the fields and shows the link as fixed, not editable", async () => {
      await openEditor();

      expect(screen.getByLabelText("Provincia")).toHaveValue("Río Negro");
      expect(screen.getByLabelText("Ciudad")).toHaveValue("General Roca");
      expect(screen.getByLabelText("Tu nombre")).toHaveValue("Juan");
      expect(screen.getByLabelText("WhatsApp")).toHaveValue("2984123456");
      expect(screen.getByLabelText("Nombre del local (opcional)")).toHaveValue(
        "Barbería Centro",
      );
      expect(screen.getByText("tengolugar.com/juan")).toBeInTheDocument();
      expect(
        screen.getByText(/Tu link no se puede cambiar/),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Tu link")).not.toBeInTheDocument();
    });

    it("prefills and saves the deposit amount in pesos and the trimmed transfer alias", async () => {
      api.editProfile.mockResolvedValue({});
      await openEditor();

      const amount = screen.getByLabelText("Monto de la seña en pesos");
      const alias = screen.getByLabelText("Alias para transferencias");
      expect(amount).toHaveValue(5000);
      expect(alias).toHaveValue("juan.turnos");
      fireEvent.change(amount, { target: { value: "7500" } });
      fireEvent.change(alias, { target: { value: "  juan.nuevo  " } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

      await waitFor(() => expect(api.editProfile).toHaveBeenCalledOnce());
      expect(api.editProfile.mock.calls[0]?.[0]).toMatchObject({
        depositAmount: 7500,
        transferAlias: "juan.nuevo",
      });
      expect(
        await screen.findByRole("button", { name: "Editar perfil" }),
      ).toBeVisible();
    });

    it("sends null when the deposit amount and alias are cleared", async () => {
      api.editProfile.mockResolvedValue({});
      await openEditor();

      fireEvent.change(screen.getByLabelText("Monto de la seña en pesos"), {
        target: { value: "" },
      });
      fireEvent.change(screen.getByLabelText("Alias para transferencias"), {
        target: { value: "" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

      await waitFor(() => expect(api.editProfile).toHaveBeenCalledOnce());
      expect(api.editProfile.mock.calls[0]?.[0]).toMatchObject({
        depositAmount: null,
        transferAlias: null,
      });
      expect(
        await screen.findByRole("button", { name: "Editar perfil" }),
      ).toBeVisible();
    });

    it("saves the edited fields, clearing a blanked optional one, and closes the editor", async () => {
      api.editProfile.mockResolvedValue({});
      await openEditor();

      fireEvent.change(screen.getByLabelText("Tu nombre"), {
        target: { value: "Juan Pérez" },
      });
      fireEvent.change(screen.getByLabelText("Nombre del local (opcional)"), {
        target: { value: "" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

      await waitFor(() => expect(api.editProfile).toHaveBeenCalled());
      expect(api.editProfile.mock.calls[0]?.[0]).toEqual({
        name: "Juan Pérez",
        whatsapp: "5492984123456",
        locationAddress: "Roca 123",
        city: "General Roca",
        province: "Río Negro",
        bio: "Cortes clásicos",
        depositAmount: 5000,
        transferAlias: "juan.turnos",
      });
      expect(
        await screen.findByRole("button", { name: "Editar perfil" }),
      ).toBeInTheDocument();
      expect(api.toast.success).toHaveBeenCalledWith("Perfil actualizado");
    });

    it("shows the server error and stays in the editor", async () => {
      api.editProfile.mockRejectedValue(
        Object.assign(new Error("Algo falló"), { data: { code: "CONFLICT" } }),
      );
      await openEditor();

      fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

      expect(await screen.findByText("Algo falló")).toBeInTheDocument();
      expect(screen.getByLabelText("Tu nombre")).toBeInTheDocument();
    });

    it("never shows a raw network error when saving the fields fails", async () => {
      api.editProfile.mockRejectedValue(new Error("Failed to fetch"));
      await openEditor();

      fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

      expect(
        await screen.findByText(
          "No pudimos guardar los cambios. Probá de nuevo.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText("Failed to fetch")).not.toBeInTheDocument();
    });

    it("goes back to the stored photo, with a Spanish message, when saving it fails", async () => {
      stubUpload();
      api.updatePhoto.mockRejectedValue(new Error("Failed to fetch"));
      await openEditor();

      fireEvent.change(screen.getByLabelText(/subí tu foto/i), {
        target: { files: [new File(["x"], "f.png", { type: "image/png" })] },
      });

      await waitFor(() =>
        expect(api.toast.error).toHaveBeenCalledWith(
          "No pudimos guardar la foto. Probá de nuevo.",
        ),
      );
      // The unsaved preview must not stay on screen as if it were saved.
      await waitFor(() =>
        expect(screen.getByAltText("Tu foto").getAttribute("src")).toContain(
          "dev/professionals/user_1/old",
        ),
      );
    });

    it("blocks another pick until the photo is saved", async () => {
      stubUpload();
      let finish: (value: unknown) => void = () => undefined;
      api.updatePhoto.mockImplementation(
        () => new Promise((resolve) => (finish = resolve)),
      );
      await openEditor();

      fireEvent.change(screen.getByLabelText(/subí tu foto/i), {
        target: { files: [new File(["x"], "f.png", { type: "image/png" })] },
      });

      await waitFor(() => expect(api.updatePhoto).toHaveBeenCalled());
      expect(screen.getByLabelText(/subí tu foto/i)).toBeDisabled();
      finish({});
      await waitFor(() =>
        expect(screen.getByLabelText(/subí tu foto/i)).toBeEnabled(),
      );
    });

    it("saves a new photo as soon as it is uploaded", async () => {
      stubUpload();
      api.updatePhoto.mockResolvedValue({});
      await openEditor();

      fireEvent.change(screen.getByLabelText(/subí tu foto/i), {
        target: { files: [new File(["x"], "f.png", { type: "image/png" })] },
      });

      await waitFor(() =>
        expect(api.updatePhoto.mock.calls[0]?.[0]).toEqual({
          photoPublicId: "dev/professionals/user_1/new",
        }),
      );
      await waitFor(() =>
        expect(api.toast.success).toHaveBeenCalledWith("Foto actualizada"),
      );
    });
  });

  it("sends a barber who has not onboarded to /agenda", async () => {
    api.me.mockResolvedValue(null);
    wrap();

    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
  });
});
