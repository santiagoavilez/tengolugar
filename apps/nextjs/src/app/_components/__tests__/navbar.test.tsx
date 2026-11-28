import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Navbar } from "../navbar";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@clerk/nextjs", () => ({
  SignedIn: () => null,
  SignOutButton: () => null,
}));

describe("navbar", () => {
  it.each([
    "/",
    "/manuel",
    "/reserva/tok_123",
    "/agenda",
    "/agenda/servicios",
    "/probar",
  ])(
    "is hidden on %s (the landing, booking pages and the agenda have their own top)",
    (pathname) => {
      nav.pathname = pathname;
      const { container } = render(<Navbar />);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it.each(["/sign-in", "/terminos"])("shows on %s", (pathname) => {
    nav.pathname = pathname;
    render(<Navbar />);
    expect(screen.getByRole("link", { name: /Tengo Lugar/ })).toBeVisible();
  });
});
