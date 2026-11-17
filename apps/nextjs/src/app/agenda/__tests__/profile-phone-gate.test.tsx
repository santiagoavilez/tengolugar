import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { fakePhoneCodePort } from "~/test/phone-code-port";
import { ProfileEditForm } from "../_components/profile-edit-form";

it("asks for a code only for a changed normalized WhatsApp", () => {
  render(
    <ProfileEditForm
      phoneCode={fakePhoneCodePort({ required: true })}
      defaultValues={{
        name: "Juan",
        whatsapp: "2984123456",
        locationAddress: "Roca 123",
        city: "Roca",
        province: "Río Negro",
      }}
      publicLink="example.com/juan"
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
      isPending={false}
    />,
  );
  expect(screen.queryByText("Enviar código")).toBeNull();
  expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  fireEvent.change(screen.getByLabelText("WhatsApp"), {
    target: { value: "1112345678" },
  });
  expect(screen.getByRole("button", { name: "Enviar código" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Guardar cambios" }),
  ).toBeDisabled();
  fireEvent.change(screen.getByLabelText("WhatsApp"), {
    target: { value: "+54 9 2984 123456" },
  });
  expect(screen.queryByText("Enviar código")).toBeNull();
  expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
});
