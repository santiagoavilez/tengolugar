import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useSignIn } from "@clerk/nextjs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DemoEntry } from "../_components/demo-entry";
import DemoPage from "../page";

const api = vi.hoisted(() => ({ startSession: vi.fn() }));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    demo: {
      startSession: {
        mutationOptions: (o: object) => ({
          mutationFn: api.startSession,
          ...o,
        }),
      },
    },
  }),
}));

const signIn = { create: vi.fn() };
const setActive = vi.fn();
const push = vi.fn();

const renderEntry = (content = <DemoEntry />) =>
  render(content, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>
        {children}
      </QueryClientProvider>
    ),
  });

describe("DemoEntry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useSignIn).mockReturnValue({
      isLoaded: true,
      signIn,
      setActive,
    } as any);
    vi.mocked(useRouter).mockReturnValue({ push } as any);
  });

  it("signs the visitor in as the demo barber with the ticket and opens the agenda", async () => {
    api.startSession.mockResolvedValue({ ticket: "tkt_1" });
    signIn.create.mockResolvedValue({
      status: "complete",
      createdSessionId: "sess_1",
    });

    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: "Entrar al panel" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/agenda"));
    expect(signIn.create).toHaveBeenCalledWith({
      strategy: "ticket",
      ticket: "tkt_1",
    });
    expect(setActive).toHaveBeenCalledWith({ session: "sess_1" });
  });

  it("shows why it could not enter, and stays on the page", async () => {
    api.startSession.mockRejectedValue(new Error("La demo no está disponible"));

    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: "Entrar al panel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La demo no está disponible",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the demo navigation alongside the panel entry", () => {
    renderEntry(<DemoPage />);

    expect(screen.getByRole("navigation", { name: "Demo" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Entrar al panel" }),
    ).toBeVisible();
  });

  it("does not replace a session that is already open", () => {
    vi.mocked(useAuth).mockReturnValue({
      isLoaded: true,
      isSignedIn: true,
      userId: "user_1",
    } as any);

    renderEntry();

    expect(
      screen.queryByRole("button", { name: "Entrar al panel" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ir a tu agenda" }),
    ).toHaveAttribute("href", "/agenda");
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  });
});
