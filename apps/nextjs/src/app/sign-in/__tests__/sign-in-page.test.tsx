import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SignInPage, { metadata } from "../[[...sign-in]]/page";

const { signInProps } = vi.hoisted(() => ({
  signInProps: vi.fn(),
}));

vi.mock("@clerk/nextjs", () => ({
  SignIn: (props: Record<string, unknown>) => {
    signInProps(props);
    return null;
  },
}));

describe("SignInPage", () => {
  it("keeps the sign-in page out of search results", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("lets a new Google user sign up from the sign-in page and land in the agenda", async () => {
    render(await SignInPage({ searchParams: Promise.resolve({}) }));

    // Without withSignUp, an OAuth sign-in for an unknown account ends in
    // "The External Account was not found." instead of creating the user.
    expect(signInProps).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/sign-in",
        routing: "path",
        withSignUp: true,
        fallbackRedirectUrl: "/agenda",
        signUpFallbackRedirectUrl: "/agenda",
      }),
    );
  });

  it("reads as signing in when reached from elsewhere", async () => {
    render(await SignInPage({ searchParams: Promise.resolve({}) }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Iniciá sesión" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/30 días gratis/)).toBeNull();
  });

  it("reads as starting the free trial when reached from the landing's trial", async () => {
    render(
      await SignInPage({ searchParams: Promise.resolve({ prueba: "1" }) }),
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Creá tu agenda" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("30 días gratis, sin tarjeta y sin permanencia."),
    ).toBeInTheDocument();
  });
});
