import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ServicesContainer } from "../_components/services/services-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  setActive: vi.fn(),
  replace: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: { queryOptions: () => ({ queryKey: ["me"], queryFn: api.me }) },
    },
    service: {
      list: {
        queryOptions: (_input: undefined, o: object) => ({
          queryKey: ["svc", "list"],
          queryFn: api.list,
          ...o,
        }),
        queryKey: () => ["svc", "list"],
      },
      create: {
        mutationOptions: (o: object) => ({ mutationFn: api.create, ...o }),
      },
      update: {
        mutationOptions: (o: object) => ({ mutationFn: api.update, ...o }),
      },
      setActive: {
        mutationOptions: (o: object) => ({ mutationFn: api.setActive, ...o }),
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
      <ServicesContainer />
    </QueryClientProvider>,
  );

const corte = {
  id: "s1",
  name: "Corte",
  durationMin: 30,
  price: 8000,
  isActive: true,
};

describe("services container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.me.mockResolvedValue({ account: {}, professional: {} });
  });

  it("sends a barber who has not onboarded to /agenda", async () => {
    api.me.mockResolvedValue(null);
    api.list.mockResolvedValue([]);
    wrap();

    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
    expect(api.list).not.toHaveBeenCalled();
  });

  it("shows an error when the services cannot be loaded", async () => {
    api.list.mockRejectedValue(new Error("boom"));
    wrap();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tus servicios",
    );
  });

  it("shows the error state, not a skeleton, when the me query fails", async () => {
    api.me.mockRejectedValue(new Error("boom"));
    wrap();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tus servicios",
    );
    expect(api.list).not.toHaveBeenCalled();
  });

  it("disables the toggles while a deactivate is pending", async () => {
    api.list.mockResolvedValue([corte, { ...corte, id: "s2", name: "Barba" }]);
    api.setActive.mockReturnValue(new Promise(() => undefined));
    wrap();

    const first = await screen.findByRole("button", {
      name: "Desactivar Corte",
    });
    fireEvent.click(first);

    await waitFor(() => expect(first).toBeDisabled());
    expect(
      screen.getByRole("button", { name: "Desactivar Barba" }),
    ).toBeDisabled();
    fireEvent.click(first);
    expect(api.setActive).toHaveBeenCalledTimes(1);
  });

  it("creates a service, toasts and reloads the list", async () => {
    api.list.mockResolvedValue([]);
    api.create.mockResolvedValue({ ...corte });
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Agregar servicio" }),
    );
    fireEvent.change(screen.getByLabelText(/nombre/i), {
      target: { value: "Corte" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^\$\s8\.000$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        { name: "Corte", durationMin: 30, price: 8000 },
        expect.anything(),
      ),
    );
    await waitFor(() => expect(api.toast.success).toHaveBeenCalled());
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  });

  it("deactivates a service by id", async () => {
    api.list.mockResolvedValue([corte]);
    api.setActive.mockResolvedValue({ ...corte, isActive: false });
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Desactivar Corte" }),
    );

    await waitFor(() =>
      expect(api.setActive).toHaveBeenCalledWith(
        { id: "s1", isActive: false },
        expect.anything(),
      ),
    );
  });

  it("updates a service with only the form fields", async () => {
    api.list.mockResolvedValue([corte]);
    api.update.mockResolvedValue(corte);
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Editar Corte" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Sumar $500" }));
    fireEvent.click(screen.getByRole("button", { name: "Sumar $500" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        { id: "s1", data: { name: "Corte", durationMin: 30, price: 9000 } },
        expect.anything(),
      ),
    );
  });

  it("toasts an error when saving fails", async () => {
    api.list.mockResolvedValue([corte]);
    api.setActive.mockRejectedValue(new Error("Servicio no encontrado"));
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Desactivar Corte" }),
    );

    await waitFor(() =>
      expect(api.toast.error).toHaveBeenCalledWith("Servicio no encontrado"),
    );
  });
});
