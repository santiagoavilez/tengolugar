import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { SignupPhoneVerification } from "~/components/signup-phone-verification";
import { fakePhoneCodePort } from "~/test/phone-code-port";

it("requests a code and returns the verified number's proof", async () => {
  const result = {
    proofToken: "proof",
    expiresAt: new Date(Date.now() + 60_000),
    trialAvailable: false,
  };
  const request = vi.fn().mockResolvedValue(undefined);
  const verify = vi.fn().mockResolvedValue(result);
  const port = fakePhoneCodePort({ required: true, request, verify });
  const verified = vi.fn();
  render(
    <SignupPhoneVerification
      phone="5492984123456"
      port={port}
      onVerified={verified}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
  expect(request).toHaveBeenCalledWith("5492984123456");
  fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verificar WhatsApp" }));
  await waitFor(() => expect(verified).toHaveBeenCalledWith(result));
  expect(verify).toHaveBeenCalledWith("5492984123456", "123456");
});

it("shows the server's message when the code is refused", async () => {
  const refused = Object.assign(new Error("El código es incorrecto."), {
    data: { code: "BAD_REQUEST" },
  });
  const verified = vi.fn();
  render(
    <SignupPhoneVerification
      phone="5492984123456"
      port={fakePhoneCodePort({
        required: true,
        verify: vi.fn().mockRejectedValue(refused),
      })}
      onVerified={verified}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
  fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verificar WhatsApp" }));
  expect(await screen.findByText("El código es incorrecto.")).toBeVisible();
  expect(verified).not.toHaveBeenCalled();
});
