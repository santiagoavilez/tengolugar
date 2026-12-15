import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DepositSettingsContainer } from "../_components/deposit/deposit-settings-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  updateDeposit: vi.fn(),
  replace: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
  usePathname: () => "/agenda/sena",
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
        queryKey: () => ["account", "me"],
      },
      updateDeposit: {
        mutationOptions: (o: object) => ({
          mutationFn: api.updateDeposit,
          ...o,
        }),
      },
    },
  }),
}));

const me = (
  deposit: {
    depositMode: "off" | "transfer";
    depositAmount: number | null;
    transferAlias: string | null;
  },
  holdMinutes = 30,
  plan: "free" | "basico" | "pro" = "pro",
) => ({
  account: { timezone: "America/Argentina/Buenos_Aires", holdMinutes },
  professional: deposit,
  plan,
});

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DepositSettingsContainer />
    </QueryClientProvider>,
  );

const depositSwitch = () =>
  screen.findByRole("switch", { name: "Cobrar seña" });

describe("deposit settings container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.updateDeposit.mockResolvedValue({});
  });

  it("says deposits are paused outside Pro, keeping the saved terms", async () => {
    api.me.mockResolvedValue(
      me(
        {
          depositMode: "transfer",
          depositAmount: 5000,
          transferAlias: "ana.unas",
        },
        30,
        "basico",
      ),
    );
    wrap();

    expect(
      await screen.findByText(
        "Tu plan no incluye seña: las reservas nuevas se confirman solas. Lo que guardaste queda para cuando pases a Pro, y las señas que ya estaban pendientes siguen igual.",
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Alias para transferencias")).toHaveValue(
      "ana.unas",
    );
  });

  it("shows no pause notice on Pro", async () => {
    api.me.mockResolvedValue(
      me({ depositMode: "off", depositAmount: null, transferAlias: null }),
    );
    wrap();
    await depositSwitch();
    expect(screen.queryByText(/Tu plan no incluye seña/)).toBeNull();
  });

  it("starts off: bookings confirm on their own and no terms are asked", async () => {
    api.me.mockResolvedValue(
      me({ depositMode: "off", depositAmount: null, transferAlias: null }),
    );
    wrap();

    expect(await depositSwitch()).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Las reservas se confirman solas.")).toBeVisible();
    expect(
      screen.queryByLabelText("Monto de la seña en pesos"),
    ).not.toBeInTheDocument();
  });

  it("warns that bookings stop being automatic before turning deposits on", async () => {
    api.me.mockResolvedValue(
      me({ depositMode: "off", depositAmount: null, transferAlias: null }),
    );
    wrap();
    fireEvent.click(await depositSwitch());
    fireEvent.change(screen.getByLabelText("Monto de la seña en pesos"), {
      target: { value: "5000" },
    });
    fireEvent.change(screen.getByLabelText("Alias para transferencias"), {
      target: { value: " ana.unas " },
    });
    fireEvent.change(screen.getByLabelText("Tiempo para mandar la seña"), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    const dialog = await screen.findByRole("dialog", {
      name: "¿Cobrar seña?",
    });
    expect(dialog).toHaveTextContent(
      "Desde ahora tus clientes van a tener que enviar el comprobante de la seña y vos lo vas a revisar a mano. Las reservas ya no se confirman solas.",
    );
    expect(api.updateDeposit).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Sí, cobrar seña" }),
    );

    await waitFor(() =>
      expect(api.updateDeposit.mock.calls[0]?.[0]).toEqual({
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
        holdMinutes: 60,
        savedMode: "off",
      }),
    );
    expect(api.toast.success).toHaveBeenCalledWith("Seña guardada");
  });

  it("asks for the amount and alias before turning deposits on", async () => {
    api.me.mockResolvedValue(
      me({ depositMode: "off", depositAmount: null, transferAlias: null }),
    );
    wrap();
    fireEvent.click(await depositSwitch());
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(
      await screen.findByText("Ingresá el monto de la seña"),
    ).toBeVisible();
    expect(
      screen.getByText("Ingresá el alias para transferencias"),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.updateDeposit).not.toHaveBeenCalled();
  });

  it("refuses an alias outside the BCRA format before asking anything", async () => {
    api.me.mockResolvedValue(
      me({ depositMode: "off", depositAmount: null, transferAlias: null }),
    );
    wrap();
    fireEvent.click(await depositSwitch());
    fireEvent.change(screen.getByLabelText("Monto de la seña en pesos"), {
      target: { value: "5000" },
    });
    fireEvent.change(screen.getByLabelText("Alias para transferencias"), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(
      await screen.findByText(
        "El alias tiene entre 6 y 20 caracteres: letras, números, puntos o guiones",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.updateDeposit).not.toHaveBeenCalled();
  });

  it("warns that bookings become automatic before turning deposits off, keeping the terms", async () => {
    api.me.mockResolvedValue(
      me({
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
      }),
    );
    wrap();
    const toggle = await depositSwitch();
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByText(
        "Las reservas quedan pendientes hasta que revises el comprobante.",
      ),
    ).toBeVisible();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    const dialog = await screen.findByRole("dialog", {
      name: "¿Dejar de cobrar seña?",
    });
    expect(dialog).toHaveTextContent(
      "Desde ahora las reservas nuevas se confirman solas, sin seña. Las que ya están esperando seña siguen igual.",
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Sí, dejar de cobrar" }),
    );

    await waitFor(() =>
      expect(api.updateDeposit.mock.calls[0]?.[0]).toEqual({
        depositMode: "off",
        depositAmount: 5000,
        transferAlias: "ana.unas",
        holdMinutes: 30,
        savedMode: "transfer",
      }),
    );
  });

  it("saves new terms without a warning while deposits stay on", async () => {
    api.me.mockResolvedValue(
      me({
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
      }),
    );
    wrap();
    await depositSwitch();
    fireEvent.change(screen.getByLabelText("Monto de la seña en pesos"), {
      target: { value: "7000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(api.updateDeposit.mock.calls[0]?.[0]).toMatchObject({
        depositMode: "transfer",
        depositAmount: 7000,
      }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("turns deposits off keeping the terms saved just before, not the ones loaded first", async () => {
    api.me
      .mockResolvedValueOnce(
        me({
          depositMode: "transfer",
          depositAmount: 5000,
          transferAlias: "ana.unas",
        }),
      )
      .mockResolvedValue(
        me({
          depositMode: "transfer",
          depositAmount: 7000,
          transferAlias: "ana.nuevo",
        }),
      );
    wrap();
    await depositSwitch();
    fireEvent.change(screen.getByLabelText("Monto de la seña en pesos"), {
      target: { value: "7000" },
    });
    fireEvent.change(screen.getByLabelText("Alias para transferencias"), {
      target: { value: "ana.nuevo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.me).toHaveBeenCalledTimes(2));

    fireEvent.click(await depositSwitch());
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Sí, dejar de cobrar",
      }),
    );

    await waitFor(() =>
      expect(api.updateDeposit.mock.calls[1]?.[0]).toMatchObject({
        depositMode: "off",
        depositAmount: 7000,
        transferAlias: "ana.nuevo",
      }),
    );
  });

  it("reloads the settings when another tab already changed the mode", async () => {
    api.me
      .mockResolvedValueOnce(
        me({ depositMode: "off", depositAmount: null, transferAlias: null }),
      )
      .mockResolvedValue(
        me({
          depositMode: "transfer",
          depositAmount: 5000,
          transferAlias: "ana.unas",
        }),
      );
    api.updateDeposit.mockRejectedValue(
      Object.assign(
        new Error("La seña cambió en otra pestaña o dispositivo."),
        {
          data: { code: "CONFLICT" },
        },
      ),
    );
    wrap();
    fireEvent.click(await depositSwitch());
    fireEvent.change(screen.getByLabelText("Monto de la seña en pesos"), {
      target: { value: "5000" },
    });
    fireEvent.change(screen.getByLabelText("Alias para transferencias"), {
      target: { value: "ana.unas" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Sí, cobrar seña",
      }),
    );

    await waitFor(() => expect(api.toast.error).toHaveBeenCalled());
    // The screen now shows what is really saved.
    await waitFor(() =>
      expect(
        screen.getByRole("switch", { name: "Cobrar seña" }),
      ).toHaveAttribute("aria-checked", "true"),
    );
    expect(api.me).toHaveBeenCalledTimes(2);
  });

  it("turns deposits off with a hold from before today's choices", async () => {
    api.me.mockResolvedValue(
      me(
        {
          depositMode: "transfer",
          depositAmount: 5000,
          transferAlias: "ana.unas",
        },
        45,
      ),
    );
    wrap();
    fireEvent.click(await depositSwitch());
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    fireEvent.click(
      within(
        await screen.findByRole("dialog", { name: "¿Dejar de cobrar seña?" }),
      ).getByRole("button", { name: "Sí, dejar de cobrar" }),
    );

    await waitFor(() =>
      expect(api.updateDeposit.mock.calls[0]?.[0]).toMatchObject({
        depositMode: "off",
        holdMinutes: 45,
      }),
    );
  });

  it("drops half-typed terms that the switch now hides", async () => {
    api.me.mockResolvedValue(
      me({
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
      }),
    );
    wrap();
    const toggle = await depositSwitch();
    fireEvent.change(screen.getByLabelText("Alias para transferencias"), {
      target: { value: "x" },
    });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Sí, dejar de cobrar",
      }),
    );

    await waitFor(() =>
      expect(api.updateDeposit.mock.calls[0]?.[0]).toMatchObject({
        depositMode: "off",
        transferAlias: "ana.unas",
      }),
    );
  });

  it("keeps the saved state when the warning is cancelled", async () => {
    api.me.mockResolvedValue(
      me({
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
      }),
    );
    wrap();
    fireEvent.click(await depositSwitch());
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cancelar",
      }),
    );

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(api.updateDeposit).not.toHaveBeenCalled();
  });
});
