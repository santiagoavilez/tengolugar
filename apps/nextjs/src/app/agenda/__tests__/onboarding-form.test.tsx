import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OnboardingForm } from "../_components/onboarding-form";

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@acme/ui/toast", () => ({ toast }));
// The debounce has its own test; here the value passes straight through.
vi.mock("~/lib/use-debounced-value", () => ({
  useDebouncedValue: (value: unknown) => value,
}));
// The photo picker has its own test; this stub "uploads" on click.
vi.mock("../_components/photo-upload", () => ({
  PhotoUpload: (props: {
    onUploaded: (id: string) => void;
    error?: string;
  }) => (
    <div>
      <button
        type="button"
        onClick={() => props.onUploaded("dev/professionals/user_1/abc")}
      >
        Elegir foto
      </button>
      {props.error && <p>{props.error}</p>}
    </div>
  ),
}));

type Props = Parameters<typeof OnboardingForm>[0];
const onSubmitDefault = vi.fn();
const onSlugSettled = vi.fn();
const baseProps: Props = {
  onSubmit: onSubmitDefault,
  isPending: false,
  linkHost: "turnobarberia.com",
  signUpload: vi.fn(),
  slugCheck: null,
  onSlugSettled,
};

const setup = (props: Partial<Props> = {}) => {
  const merged = { ...baseProps, ...props };
  const view = render(<OnboardingForm {...merged} />);
  return {
    ...view,
    update: (next: Partial<Props>) =>
      view.rerender(<OnboardingForm {...merged} {...next} />),
  };
};

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submitButton = () =>
  screen.getByRole("button", { name: /crear mi cuenta|creando/i });
const submit = () => fireEvent.click(submitButton());
const fillValid = () => {
  fireEvent.click(screen.getByRole("button", { name: /elegir foto/i }));
  type(/^tu nombre/i, "Manuel Pérez");
  type(/whatsapp/i, "+54 9 2984 123456");
  type(/dirección/i, "  Roca 123, Neuquén ");
};

describe("onboarding form", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows Spanish field errors and does not submit an empty form", async () => {
    setup();
    submit();

    expect(await screen.findByText("Ingresá tu nombre")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu WhatsApp")).toBeInTheDocument();
    expect(
      screen.getByText("Ingresá la dirección donde atendés"),
    ).toBeInTheDocument();
    expect(screen.getByText("Subí tu foto")).toBeInTheDocument();
    expect(onSubmitDefault).not.toHaveBeenCalled();
  });

  it("tells the user how to write a WhatsApp number that does not fit", async () => {
    setup();
    type(/whatsapp/i, "0298 15 4123456");
    submit();

    expect(
      await screen.findByText(/sin el 0 y sin el 15, por ejemplo 2984 123456/),
    ).toBeInTheDocument();
  });

  it("generates the link from the name until the barber edits it", () => {
    setup();
    type(/^tu nombre/i, "Manuel Pérez");
    expect(screen.getByLabelText(/tu link/i)).toHaveValue("manuel-perez");

    type(/tu link/i, "ciro");
    type(/^tu nombre/i, "Manuel Pérez Gómez");

    expect(screen.getByLabelText(/tu link/i)).toHaveValue("ciro");
    expect(screen.getByText("turnobarberia.com/")).toBeVisible();
  });

  it("asks the container to check the settled slug", () => {
    setup();
    type(/tu link/i, "ciro");

    expect(onSlugSettled).toHaveBeenLastCalledWith("ciro");
  });

  it("shows checking, then available, and blocks submit only while unresolved", () => {
    const { update } = setup();
    type(/tu link/i, "ciro");
    expect(screen.getByText(/revisando/i)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();

    update({ slugCheck: { slug: "ciro", available: true } });

    expect(screen.getByText(/disponible/i)).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it("flags an unavailable link as a field error and a toast, and disables submit", async () => {
    const { update } = setup();
    type(/tu link/i, "agenda");

    update({
      slugCheck: { slug: "agenda", available: false, reason: "reserved" },
    });

    expect(
      await screen.findByText("Ese link no está disponible"),
    ).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Ese link no está disponible");
    expect(submitButton()).toBeDisabled();
  });

  it("clears the field error once the link becomes available", async () => {
    const { update } = setup();
    type(/tu link/i, "ciro");
    update({ slugCheck: { slug: "ciro", available: false, reason: "taken" } });
    await screen.findByText("Ese link no está disponible");

    type(/tu link/i, "ciro-2");
    update({ slugCheck: { slug: "ciro-2", available: true } });

    await waitFor(() =>
      expect(screen.queryByText("Ese link no está disponible")).toBeNull(),
    );
  });

  it("ignores a stale verdict for a slug that is no longer in the field", () => {
    const { update } = setup();
    type(/tu link/i, "ciro-2");

    update({ slugCheck: { slug: "ciro", available: true } });

    expect(screen.getByText(/revisando/i)).toBeInTheDocument();
  });

  it("counts the bio characters", () => {
    setup();
    type(/sobre vos/i, "Cortes clásicos");

    expect(screen.getByText("15/280")).toBeInTheDocument();
  });

  it("submits the normalized values", async () => {
    const onSubmit = vi.fn();
    const { update } = setup({ onSubmit });
    fillValid();
    update({ slugCheck: { slug: "manuel-perez", available: true } });
    submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({
      name: "Manuel Pérez",
      slug: "manuel-perez",
      whatsapp: "5492984123456",
      locationAddress: "Roca 123, Neuquén",
      locationName: undefined,
      bio: undefined,
      photoPublicId: "dev/professionals/user_1/abc",
    });
  });

  it("shows the server error and disables the button while submitting", () => {
    setup({
      errorMessage: "Ese link ya está en uso, elegí otro",
      isPending: true,
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ese link ya está en uso, elegí otro",
    );
    expect(screen.getByRole("button", { name: /creando/i })).toBeDisabled();
  });
});
