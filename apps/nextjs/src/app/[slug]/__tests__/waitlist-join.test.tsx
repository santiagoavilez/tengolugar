import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WaitlistForm, WaitlistJoin } from "../_components/waitlist-join";

const api = vi.hoisted(() => ({ join: vi.fn(), publicKey: vi.fn() }));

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

  it("joins without push where the browser cannot receive it, and says the barber writes", async () => {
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
      await screen.findByText(/el barbero te escribe por WhatsApp/),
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
});
