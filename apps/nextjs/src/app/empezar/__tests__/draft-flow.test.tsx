import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TRIAL_HREF } from "~/app/_components/landing/create-agenda";
import { readDraft } from "~/lib/onboarding-draft";
import { DraftContainer } from "../_components/draft-container";

const getStorage = () => window.localStorage;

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

const finishedDraft = {
  version: 1,
  name: "Estudio Luz",
  service: { name: "Manicura", durationMin: 45 },
  hours: { days: [1], startMinute: 600, endMinute: 960 },
};

const openPreview = async () => {
  window.localStorage.setItem(
    "tl_onboarding_draft_v1",
    JSON.stringify(finishedDraft),
  );
  render(<DraftContainer linkHost="tengolugar.com" />);
  for (let i = 0; i < 3; i++) {
    const next =
      screen.queryByRole("button", { name: "Siguiente" }) ??
      screen.queryByRole("button", { name: "Ver vista previa" });
    if (!next) break;
    fireEvent.click(next);
  }
  await screen.findByRole("heading", { name: "Vista previa de tu link" });
};

describe("pre-signup draft", () => {
  beforeEach(() => {
    window.localStorage.clear();
    clerk.signedIn = false;
  });

  it("saves each step and offers an unclaimed link preview before signup", async () => {
    const { unmount } = render(<DraftContainer linkHost="tengolugar.com" />);

    fireEvent.change(
      await screen.findByLabelText("Nombre del negocio o rubro"),
      {
        target: { value: "Estudio Lúz" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(readDraft(getStorage)).toMatchObject({
      status: "valid",
      draft: { name: "Estudio Lúz" },
    });

    unmount();
    render(<DraftContainer linkHost="tengolugar.com" />);
    fireEvent.change(await screen.findByLabelText("Nombre del servicio"), {
      target: { value: "Manicura" },
    });
    fireEvent.click(screen.getByRole("button", { name: "45 min" }));
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(readDraft(getStorage)).toMatchObject({
      status: "valid",
      draft: { service: { name: "Manicura", durationMin: 45 } },
    });

    fireEvent.click(screen.getByRole("button", { name: "Ver vista previa" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Elegí al menos un día",
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Lunes" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Sábado" }));
    fireEvent.change(screen.getByLabelText("Desde"), {
      target: { value: "10:30" },
    });
    fireEvent.change(screen.getByLabelText("Hasta"), {
      target: { value: "16:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ver vista previa" }));

    expect(
      screen.getByRole("heading", { name: "Vista previa de tu link" }),
    ).toBeInTheDocument();
    expect(screen.getByText("tengolugar.com/estudio-luz")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Crear mi agenda gratis" }),
    ).toHaveAttribute("href", TRIAL_HREF);
    expect(readDraft(getStorage)).toEqual({
      status: "valid",
      draft: {
        version: 1,
        name: "Estudio Lúz",
        service: { name: "Manicura", durationMin: 45 },
        hours: { days: [1, 6], startMinute: 630, endMinute: 960 },
      },
    });
  });

  it("signs out an open session (the demo) before the signup CTA, so sign-in does not land back in it", async () => {
    clerk.signedIn = true;
    await openPreview();

    expect(
      screen.queryByRole("link", { name: "Crear mi agenda gratis" }),
    ).not.toBeInTheDocument();
    const cta = screen.getByRole("button", { name: "Crear mi agenda gratis" });
    expect(cta.closest("[data-sign-out-redirect]")).toHaveAttribute(
      "data-sign-out-redirect",
      TRIAL_HREF,
    );
    fireEvent.click(cta);
    expect(readDraft(getStorage)).toMatchObject({ status: "valid" });
  });
});
