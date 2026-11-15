import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HelpPage from "../ayuda/page";

const api = vi.hoisted(() => ({ me: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("~/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "https://turnos.example:8443" },
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({
          queryKey: ["account", "me"],
          queryFn: api.me,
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
      <HelpPage />
    </QueryClientProvider>,
  );

describe("help page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.me.mockResolvedValue({
      professional: { name: "Juan", slug: "juan-perez" },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("renders the three guides, the barber's link and notification settings", async () => {
    wrap();

    const sharing = await screen.findByRole("region", {
      name: "Compartir tu link",
    });
    expect(within(sharing).getByRole("heading", { level: 2 })).toBeVisible();
    expect(
      within(sharing).getByText("turnos.example:8443/juan-perez"),
    ).toBeVisible();
    expect(within(sharing).getByText(/estado de WhatsApp/)).toBeVisible();
    expect(within(sharing).getByText(/bio de Instagram/)).toBeVisible();
    expect(within(sharing).getByText(/Mandalo a tus clientes/)).toBeVisible();
    expect(
      within(sharing).getByText(/imagen lista para tus estados y un póster/),
    ).toBeVisible();
    expect(
      within(sharing).getByRole("link", { name: "Ver imagen y póster" }),
    ).toHaveAttribute("href", "/agenda/compartir");
    expect(
      within(sharing).getByRole("button", { name: "Copiar link" }),
    ).toBeVisible();

    const notices = screen.getByRole("region", { name: "Activar avisos" });
    expect(
      within(notices).getByText(/turnos nuevos y cancelados/),
    ).toBeVisible();
    expect(
      within(notices).getByText(/iPhone.*instalá la app primero/),
    ).toBeVisible();
    expect(
      within(notices).getByRole("link", { name: "Ir a notificaciones" }),
    ).toHaveAttribute("href", "/agenda/notificaciones");

    const install = screen.getByRole("region", { name: "Instalar la app" });
    expect(within(install).getByText(/Android.*Chrome/)).toBeVisible();
    expect(
      within(install).getByText(/botón “Instalar app” de abajo a la derecha/),
    ).toBeVisible();
    expect(
      within(install).getByText(
        /⋮.*Agregar a pantalla principal.*Instalar app/,
      ),
    ).toBeVisible();
    expect(within(install).getByText(/iPhone.*Safari/)).toBeVisible();
    expect(
      within(install).getByText(/Compartir.*Agregar a inicio/),
    ).toBeVisible();
  });

  it("returns to settings and keeps only the Ajustes tab active", () => {
    wrap();

    expect(
      screen.getByRole("heading", { name: "Ayuda", level: 1 }),
    ).toBeVisible();
    const nav = screen.getByRole("navigation", {
      name: "Secciones de tu agenda",
    });
    expect(within(nav).getByRole("link", { name: "Ajustes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getAllByRole("link", { current: "page" })).toHaveLength(
      1,
    );
    expect(
      screen
        .getAllByRole("link", { name: "Ajustes" })
        .find((link) => !nav.contains(link)),
    ).toHaveAttribute("href", "/agenda/ajustes");
  });

  it("copies the current site's full link through the shared public-link actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Copiar link" }));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/juan-perez`,
      ),
    );
    expect(
      await screen.findByRole("button", { name: "¡Link copiado!" }),
    ).toBeVisible();
  });

  it("keeps the link visible when the browser refuses to copy", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Copiar link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos copiarlo. Seleccionalo a mano.",
    );
    expect(screen.getByText("turnos.example:8443/juan-perez")).toBeVisible();
  });

  it("does not show a public link while the account is loading", () => {
    api.me.mockReturnValue(new Promise(() => undefined));
    wrap();

    expect(screen.queryByRole("button", { name: "Copiar link" })).toBeNull();
    expect(
      screen.queryByRole("region", { name: "Compartir tu link" }),
    ).toBeNull();
    expect(api.replace).not.toHaveBeenCalled();
  });

  it("redirects a barber who has not onboarded to the agenda", async () => {
    api.me.mockResolvedValue(null);
    wrap();

    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
    expect(screen.queryByRole("button", { name: "Copiar link" })).toBeNull();
  });

  it("shows an account load error instead of a fabricated public link", async () => {
    api.me.mockRejectedValue(new Error("unavailable"));
    wrap();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tu cuenta",
    );
    expect(screen.queryByRole("button", { name: "Copiar link" })).toBeNull();
    expect(api.replace).not.toHaveBeenCalled();
  });
});
