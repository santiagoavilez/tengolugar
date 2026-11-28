import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DemoStrip } from "../demo-strip";

const clerk = vi.hoisted(() => ({ signedIn: false }));

vi.mock("@clerk/nextjs", () => ({
  SignOutButton: (props: {
    children: React.ReactNode;
    redirectUrl?: string;
  }) => (
    <span data-sign-out-redirect={props.redirectUrl}>{props.children}</span>
  ),
  SignedIn: (props: { children: React.ReactNode }) =>
    clerk.signedIn ? props.children : null,
  SignedOut: (props: { children: React.ReactNode }) =>
    clerk.signedIn ? null : props.children,
}));

beforeEach(() => {
  clerk.signedIn = false;
});

describe("DemoStrip", () => {
  it.each(["public", "entry"] as const)(
    "provides a way back to the landing demo and a trial CTA in the %s demo bar",
    (where) => {
      render(<DemoStrip where={where} />);

      const bar = screen.getByRole("navigation", { name: "Demo" });
      expect(within(bar).getByText("Estás viendo una demo")).toBeVisible();
      expect(within(bar).getByRole("link", { name: "Volver" })).toHaveAttribute(
        "href",
        "/#demo",
      );
      expect(
        within(bar).getByRole("link", { name: "Crear mi agenda gratis" }),
      ).toHaveAttribute("href", "/sign-in?prueba=1");
    },
  );

  it.each(["public", "entry"] as const)(
    "signs out first when the %s demo bar CTA is tapped with an open session, so it reaches the trial and not the demo agenda",
    (where) => {
      clerk.signedIn = true;
      render(<DemoStrip where={where} />);

      const bar = screen.getByRole("navigation", { name: "Demo" });
      expect(
        within(bar).queryByRole("link", { name: "Crear mi agenda gratis" }),
      ).not.toBeInTheDocument();
      const cta = within(bar).getByRole("button", {
        name: "Crear mi agenda gratis",
      });
      expect(cta).toBeVisible();
      expect(cta.closest("[data-sign-out-redirect]")).toHaveAttribute(
        "data-sign-out-redirect",
        "/sign-in?prueba=1",
      );
    },
  );

  it("on the demo booking page, says nothing is real and opens the panel", () => {
    render(<DemoStrip where="public" />);

    expect(screen.getByText(/nada de lo que reserves es real/i)).toBeVisible();
    expect(screen.getByText(/no uses tu número/i)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Ver el panel del profesional" }),
    ).toHaveAttribute("href", "/probar");
  });

  it("in the demo panel, links the booking page and signs out to create an agenda", () => {
    render(<DemoStrip where="panel" />);

    expect(screen.getByText(/se reinician todas las noches/i)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Ver su página de reservas" }),
    ).toHaveAttribute("href", "/demo");
    expect(
      screen.getByRole("button", { name: "Crear mi agenda" }),
    ).toBeVisible();
  });
});
