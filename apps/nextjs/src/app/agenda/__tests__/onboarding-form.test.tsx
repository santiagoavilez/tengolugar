import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakePhoneCodePort } from "~/test/phone-code-port";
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
const onSlugSettled = vi.fn();
const baseProps: Props = {
  onSubmit: vi.fn(),
  isPending: false,
  linkHost: "turnobarberia.com",
  signUpload: vi.fn(),
  slugCheck: null,
  onSlugSettled,
  phoneCode: fakePhoneCodePort(),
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
type Update = ReturnType<typeof setup>["update"];

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const next = () => click(/siguiente/i);
const heading = () => screen.getByRole("heading", { level: 2 });
const available = (slug = "manuel-perez") => ({
  slugCheck: { slug, available: true },
});

const fillStep1 = () => {
  click(/elegir foto/i);
  type(/^tu nombre/i, "Manuel Pérez");
};
const fillStep2 = () => {
  type(/whatsapp/i, "+54 9 2984 123456");
  type(/dirección/i, "  Roca 123 ");
  type(/^provincia/i, "Neuquén");
  type(/^ciudad/i, "  Mi pueblo  ");
};
const goToStep2 = async (update: Update) => {
  fillStep1();
  update(available());
  next();
  await screen.findByText("Paso 2 de 3");
};
const goToStep3 = async (update: Update) => {
  await goToStep2(update);
  fillStep2();
  next();
  await screen.findByText("Paso 3 de 3");
};

describe("onboarding form", () => {
  beforeEach(() => vi.clearAllMocks());

  it("starts on step 1 with the progress and only that step's fields", () => {
    setup();

    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Tu perfil");
    expect(screen.getByLabelText(/^tu nombre/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/whatsapp/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /atrás/i })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /crear mi cuenta/i }),
    ).toBeNull();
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

  it("blocks step 1 on a missing photo and a missing name", async () => {
    setup();
    next();

    expect(await screen.findByText("Ingresá tu nombre")).toBeInTheDocument();
    expect(screen.getByText("Subí tu foto")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Tu perfil");
  });

  it("clears the step 1 errors as soon as the fields become valid, without blurring", async () => {
    setup();
    next();
    await screen.findByText("Ingresá tu nombre");
    expect(screen.getByText("Elegí tu link")).toBeInTheDocument();

    click(/elegir foto/i);
    type(/^tu nombre/i, "Manuel Pérez");

    await waitFor(() => {
      expect(screen.queryByText("Ingresá tu nombre")).toBeNull();
      expect(screen.queryByText("Elegí tu link")).toBeNull();
    });
    expect(screen.queryByText("Subí tu foto")).toBeNull();
  });

  it("does not validate on first typing before any attempt", () => {
    setup();
    type(/^tu nombre/i, "M");
    type(/^tu nombre/i, "");

    expect(screen.queryByText("Ingresá tu nombre")).toBeNull();
  });

  it("blocks step 1 without a photo even when the link is available", async () => {
    const { update } = setup();
    type(/^tu nombre/i, "Manuel Pérez");
    update(available());
    next();

    expect(await screen.findByText("Subí tu foto")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Tu perfil");
  });

  it("shows checking, then available, and gates Next on the verdict", () => {
    const { update } = setup();
    fillStep1();
    expect(screen.getByText(/revisando/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /siguiente/i })).toBeDisabled();

    update(available());

    expect(screen.getByText(/disponible/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /siguiente/i })).toBeEnabled();
  });

  it("flags an unavailable link as a field error and a toast, and stays on step 1", async () => {
    const { update } = setup();
    fillStep1();
    type(/tu link/i, "agenda");

    update({
      slugCheck: { slug: "agenda", available: false, reason: "reserved" },
    });

    expect(
      await screen.findByText("Ese link no está disponible"),
    ).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Ese link no está disponible");
    expect(screen.getByRole("button", { name: /siguiente/i })).toBeDisabled();
    expect(heading()).toHaveTextContent("Tu perfil");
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

  it("moves to step 2, focuses its heading and validates only its fields", async () => {
    const { update } = setup();
    await goToStep2(update);

    expect(heading()).toHaveTextContent("Contacto y ubicación");
    // Focus moves in an effect after the step renders; slow CI runners can assert before it runs.
    await waitFor(() => expect(heading()).toHaveFocus());

    type(/whatsapp/i, "0298 15 4123456");
    next();

    expect(
      await screen.findByText(/sin el 0 y sin el 15, por ejemplo 2984 123456/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ingresá la dirección donde atendés"),
    ).toBeInTheDocument();
    expect(screen.getByText("Paso 2 de 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Provincia")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByText("Ingresá tu ciudad")).toBeInTheDocument();
  });

  it("keeps the values when going back and forward", async () => {
    const { update } = setup();
    await goToStep2(update);
    fillStep2();

    click(/atrás/i);
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
    expect(screen.getByLabelText(/^tu nombre/i)).toHaveValue("Manuel Pérez");
    expect(screen.getByLabelText(/tu link/i)).toHaveValue("manuel-perez");

    next();
    await screen.findByText("Paso 2 de 3");
    expect(screen.getByLabelText(/whatsapp/i)).toHaveValue("+54 9 2984 123456");
    expect(screen.getByLabelText(/dirección/i)).toHaveValue("  Roca 123 ");
  });

  it("reviews the values on step 3, counts the bio and offers submit", async () => {
    const { update } = setup();
    await goToStep3(update);

    expect(screen.getByText("turnobarberia.com/manuel-perez")).toBeVisible();
    expect(
      screen.getByText("Roca 123, Mi pueblo, Neuquén"),
    ).toBeInTheDocument();
    expect(screen.getByText("Atiendo en mi domicilio")).toBeInTheDocument();
    type(/sobre vos/i, "Cortes clásicos");
    expect(screen.getByText("15/280")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /siguiente/i })).toBeNull();
    expect(
      screen.getByRole("button", { name: /crear mi cuenta/i }),
    ).toBeEnabled();
  });

  it("submits the normalized values once, only from the last step", async () => {
    const onSubmit = vi.fn();
    const { update } = setup({ onSubmit });
    await goToStep3(update);
    expect(onSubmit).not.toHaveBeenCalled();

    click(/crear mi cuenta/i);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({
      name: "Manuel Pérez",
      slug: "manuel-perez",
      whatsapp: "5492984123456",
      locationAddress: "Roca 123",
      city: "Mi pueblo",
      province: "Neuquén",
      locationName: undefined,
      bio: undefined,
      photoPublicId: "dev/professionals/user_1/abc",
    });
  });

  it("returns to step 1 with the field error when the server reports a taken link", async () => {
    const { update } = setup();
    await goToStep3(update);

    update({
      ...available(),
      submitError: {
        code: "CONFLICT",
        message: "Ese link ya está en uso, elegí otro",
      },
    });

    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
    expect(
      screen.getByText("Ese link ya está en uso, elegí otro"),
    ).toBeInTheDocument();
  });

  it("shows other server errors on the last step and disables submit while pending", async () => {
    const { update } = setup();
    await goToStep3(update);

    update({
      ...available(),
      submitError: { message: "Algo salió mal" },
      isPending: true,
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Algo salió mal");
    expect(screen.getByRole("button", { name: /creando/i })).toBeDisabled();
  });
});

it("blocks the contact step until its WhatsApp is proven and warns about a used trial", async () => {
  const verify = vi.fn().mockResolvedValue({
    proofToken: "token-token-token-token",
    expiresAt: new Date(Date.now() + 60_000),
    trialAvailable: false,
  });
  const { update } = setup({
    phoneCode: fakePhoneCodePort({ required: true, verify }),
  });
  await goToStep2(update);
  fillStep2();
  expect(screen.getByRole("button", { name: /siguiente/i })).toBeDisabled();
  click(/enviar código/i);
  fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
    target: { value: "123456" },
  });
  click(/verificar whatsapp/i);
  expect(
    await screen.findByText(
      "Este WhatsApp ya usó la prueba gratuita. Tu cuenta se va a crear en el plan Free: tu link toma turnos igual, y podés pasar a Básico o Pro cuando quieras.",
    ),
  ).toBeVisible();
  expect(verify).toHaveBeenCalledWith(
    expect.stringMatching(/^549\d{10}$/),
    "123456",
  );
  next();
  await screen.findByText("Paso 3 de 3");
});
