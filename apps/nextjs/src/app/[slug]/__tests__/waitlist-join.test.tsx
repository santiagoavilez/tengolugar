import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WaitlistForm, WaitlistJoin } from "../_components/waitlist-join";

const api = vi.hoisted(() => ({
  join: vi.fn(),
  publicKey: vi.fn(),
  requestCode: vi.fn(),
  verifyCode: vi.fn(),
}));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    bookingReminder: {
      publicKey: {
        queryOptions: () => ({ queryKey: ["key"], queryFn: api.publicKey }),
      },
    },
    waitlist: {
      join: {
        mutationOptions: (o: object) => ({ mutationFn: api.join, ...o }),
      },
    },
    publicBooking: {
      requestCode: {
        mutationOptions: (o: object) => ({ mutationFn: api.requestCode, ...o }),
      },
      verifyCode: {
        mutationOptions: (o: object) => ({ mutationFn: api.verifyCode, ...o }),
      },
    },
  }),
}));

const fillContact = () => {
  fireEvent.change(screen.getByLabelText("Tu nombre"), {
    target: { value: "Ana" },
  });
  fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
    target: { value: "2984 12-3456" },
  });
};

describe("waitlist form", () => {
  it("sends the normalized contact, the chosen day and band; any day by default", async () => {
    const onSubmit = vi.fn();
    render(
      <WaitlistForm
        today="2026-11-09"
        canPush={false}
        isPending={false}
        onSubmit={onSubmit}
      />,
    );
    // Push is not offered where the browser cannot receive it.
    expect(screen.queryByLabelText(/Avisame al celular/)).toBeNull();

    fillContact();
    fireEvent.click(screen.getByRole("button", { name: "Tarde" }));
    fireEvent.click(screen.getByRole("button", { name: "Anotarme" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        clientName: "Ana",
        clientPhone: "5492984123456",
        preferredDate: null,
        preferredBand: "afternoon",
        wantsPush: false,
      }),
    );

    fireEvent.change(screen.getByLabelText("¿Qué día?"), {
      target: { value: "2026-11-10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Anotarme" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenLastCalledWith(
        expect.objectContaining({ preferredDate: "2026-11-10" }),
      ),
    );
  });

  it("refuses a number that is not a WhatsApp", async () => {
    const onSubmit = vi.fn();
    render(
      <WaitlistForm
        today="2026-11-09"
        canPush
        isPending={false}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.change(screen.getByLabelText("Tu nombre"), {
      target: { value: "Ana" },
    });
    fireEvent.change(screen.getByLabelText("Tu WhatsApp"), {
      target: { value: "123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Anotarme" }));
    expect(await screen.findByText(/sin el 0 y sin el 15/)).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("waitlist join", () => {
  beforeEach(() => vi.resetAllMocks());

  it("joins without push where the browser cannot receive it, and says the professional writes", async () => {
    api.publicKey.mockResolvedValue("key");
    api.join.mockResolvedValue({ ok: true });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <WaitlistJoin slug="manuel" today="2026-11-09" />
      </QueryClientProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Avisame si se libera un turno/ }),
    );
    fillContact();
    fireEvent.click(screen.getByRole("button", { name: "Anotarme" }));

    expect(
      await screen.findByText(/el profesional te escribe por WhatsApp/),
    ).toBeVisible();
    expect(api.join).toHaveBeenCalledWith(
      {
        slug: "manuel",
        clientName: "Ana",
        clientPhone: "5492984123456",
        preferredDate: null,
        preferredBand: "any",
        device: undefined,
      },
      expect.anything(),
    );
  });

  const renderJoin = () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <WaitlistJoin slug="manuel" today="2026-11-09" phoneCodeRequired />
      </QueryClientProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Avisame si se libera un turno/ }),
    );
    fillContact();
    fireEvent.click(screen.getByRole("button", { name: "Anotarme" }));
  };
  const PROOF = "p".repeat(43);

  it("asks for the WhatsApp code first, then joins with the proof and keeps it", async () => {
    localStorage.clear();
    api.publicKey.mockResolvedValue("key");
    api.requestCode.mockResolvedValue({
      codeRequired: true,
      expiresAt: new Date(),
    });
    api.verifyCode.mockResolvedValue({
      proofToken: PROOF,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    api.join.mockResolvedValue({ ok: true });
    renderJoin();

    expect(
      await screen.findByText("Te mandamos un código por WhatsApp"),
    ).toBeVisible();
    expect(api.requestCode).toHaveBeenCalledWith(
      { slug: "manuel", clientPhone: "5492984123456" },
      expect.anything(),
    );
    expect(api.join).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Código de WhatsApp"), {
      target: { value: "123456" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Verificar y anotarme" }),
    );

    expect(await screen.findByText(/Listo, te anotamos/)).toBeVisible();
    expect(api.verifyCode).toHaveBeenCalledWith(
      { slug: "manuel", clientPhone: "5492984123456", code: "123456" },
      expect.anything(),
    );
    expect(api.join).toHaveBeenCalledWith(
      expect.objectContaining({
        clientPhone: "5492984123456",
        proofToken: PROOF,
      }),
      expect.anything(),
    );
    expect(localStorage.getItem("turno:phone-proofs")).toContain(PROOF);
  });

  it("joins without a code when the server says none is needed anymore, and shows its refusal", async () => {
    localStorage.clear();
    api.publicKey.mockResolvedValue("key");
    api.requestCode.mockResolvedValue({ codeRequired: false });
    api.join.mockResolvedValue({ ok: true });
    renderJoin();

    expect(await screen.findByText(/Listo, te anotamos/)).toBeVisible();
    expect(api.join).toHaveBeenCalledWith(
      expect.objectContaining({
        clientPhone: "5492984123456",
        proofToken: undefined,
      }),
      expect.anything(),
    );
    expect(screen.queryByText("Te mandamos un código por WhatsApp")).toBeNull();
  });

  it("shows the refusal when a code-free join would replace an existing entry", async () => {
    localStorage.clear();
    api.publicKey.mockResolvedValue("key");
    api.requestCode.mockResolvedValue({ codeRequired: false });
    api.join.mockRejectedValue(
      new TRPCClientError(
        "Ya estás anotado en la lista de espera con este WhatsApp.",
        {
          result: {
            error: {
              code: -32003,
              message:
                "Ya estás anotado en la lista de espera con este WhatsApp.",
              data: { code: "FORBIDDEN", httpStatus: 403 },
            },
          },
        },
      ),
    );
    renderJoin();

    expect(
      await screen.findByText(
        "Ya estás anotado en la lista de espera con este WhatsApp.",
      ),
    ).toBeVisible();
    expect(api.requestCode).toHaveBeenCalledTimes(1);
  });

  it("joins without a code when this browser already proved the phone", async () => {
    localStorage.setItem(
      "turno:phone-proofs",
      JSON.stringify([
        {
          slug: "manuel",
          phone: "5492984123456",
          token: PROOF,
          expiresAt: Date.now() + 86_400_000,
        },
      ]),
    );
    api.publicKey.mockResolvedValue("key");
    api.join.mockResolvedValue({ ok: true });
    renderJoin();

    expect(await screen.findByText(/Listo, te anotamos/)).toBeVisible();
    expect(api.requestCode).not.toHaveBeenCalled();
    expect(api.join).toHaveBeenCalledWith(
      expect.objectContaining({ proofToken: PROOF }),
      expect.anything(),
    );
  });

  it("shows the error instead of sending another code when a fresh proof is refused", async () => {
    localStorage.clear();
    api.publicKey.mockResolvedValue("key");
    api.requestCode.mockResolvedValue({
      codeRequired: true,
      expiresAt: new Date(),
    });
    api.verifyCode.mockResolvedValue({
      proofToken: PROOF,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    api.join.mockRejectedValue(
      new TRPCClientError("Verificá tu WhatsApp con un código para anotarte.", {
        result: {
          error: {
            code: -32003,
            message: "Verificá tu WhatsApp con un código para anotarte.",
            data: { code: "FORBIDDEN", httpStatus: 403 },
          },
        },
      }),
    );
    renderJoin();
    fireEvent.change(await screen.findByLabelText("Código de WhatsApp"), {
      target: { value: "123456" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Verificar y anotarme" }),
    );

    expect(
      await screen.findByText(
        "Verificá tu WhatsApp con un código para anotarte.",
      ),
    ).toBeVisible();
    // One paid message only: no second code for a proof that was just issued.
    expect(api.requestCode).toHaveBeenCalledTimes(1);
  });
});
