import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OnboardingForm } from "../_components/onboarding-form";

const setup = (props: Partial<Parameters<typeof OnboardingForm>[0]> = {}) => {
  const onSubmit = vi.fn();
  render(
    <OnboardingForm
      onSubmit={onSubmit}
      isPending={false}
      linkHost="turnobarberia.com"
      {...props}
    />,
  );
  return { onSubmit };
};

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));

describe("onboarding form", () => {
  it("shows errors and does not submit when name is empty", () => {
    const { onSubmit } = setup();
    type(/link público/i, "juan");
    submit();

    expect(screen.getByText("Ingresá tu nombre")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows an error and does not submit when the slug is invalid", () => {
    const { onSubmit } = setup();
    type(/nombre$/i, "Juan");
    type(/link público/i, "Juan Pérez!");
    submit();

    expect(
      screen.getByText("Usá solo minúsculas, números y guiones"),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("previews the public link while typing the slug", () => {
    setup();
    type(/link público/i, "juan-barber");

    expect(screen.getByText("turnobarberia.com/juan-barber")).toBeVisible();
  });

  it("submits the parsed values", () => {
    const { onSubmit } = setup();
    type(/nombre$/i, "  Juan Pérez ");
    type(/link público/i, "juan-perez");
    type(/whatsapp/i, "+54 9 11 5555 5555");
    type(/nombre del local/i, "Barbería Juan");
    submit();

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Juan Pérez",
      slug: "juan-perez",
      timezone: "America/Argentina/Buenos_Aires",
      whatsapp: "+54 9 11 5555 5555",
      locationName: "Barbería Juan",
      locationAddress: undefined,
    });
  });

  it("shows the server error next to the form", () => {
    setup({ errorMessage: "Ese link ya está en uso, elegí otro" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ese link ya está en uso, elegí otro",
    );
  });

  it("disables the button while submitting", () => {
    setup({ isPending: true });

    expect(screen.getByRole("button", { name: /creando/i })).toBeDisabled();
  });
});
