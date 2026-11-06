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
  it.each(["/manuel", "/reserva/tok_123"])(
    "is hidden on the client's booking page %s",
    (pathname) => {
      nav.pathname = pathname;
      const { container } = render(<Navbar />);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it.each(["/", "/agenda", "/agenda/servicios"])("shows on %s", (pathname) => {
    nav.pathname = pathname;
    render(<Navbar />);
    expect(screen.getByRole("link", { name: /Turnos/ })).toBeVisible();
  });
});
