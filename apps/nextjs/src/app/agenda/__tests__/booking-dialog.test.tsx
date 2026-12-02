import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DayBooking } from "../_components/day/types";
import { BookingDialog } from "../_components/day/booking-dialog";

const BA = "America/Argentina/Buenos_Aires";
const z = (hhmm: string) => new Date(`2026-11-09T${hhmm}:00Z`);

const appointment: DayBooking = {
  id: "b1",
  kind: "appointment",
  status: "confirmed",
  startsAt: z("13:00"),
  endsAt: z("13:30"),
  note: null,
  clientName: "Juan",
  clientPhone: "5492984123456",
  service: { id: "s1", name: "Corte", durationMin: 30 },
};

const renderDialog = (
  booking: DayBooking | null,
  over: Partial<Parameters<typeof BookingDialog>[0]> = {},
) => {
  const props = {
    booking,
    timeZone: BA,
    // Before the appointment starts: no attendance yet.
    now: z("12:00"),
    professionalName: "Santi",
    bookingLink: "https://tengolugar.com/santi",
    isPending: false,
    isMarking: false,
    onCancelBooking: vi.fn(),
    onMarkAttendance: vi.fn(),
    onRemind: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  render(<BookingDialog {...props} />);
  return props;
};

describe("booking dialog", () => {
  it("shows the time range, service, client and a wa.me link", () => {
    renderDialog(appointment);

    expect(screen.getByRole("dialog")).toHaveTextContent("10:00–10:30");
    expect(screen.getByRole("heading", { name: "Corte" })).toBeVisible();
    expect(screen.getByText("Juan")).toBeVisible();
    expect(screen.getByRole("link", { name: "5492984123456" })).toHaveAttribute(
      "href",
      "https://wa.me/5492984123456",
    );
  });

  it("has no link when there is no phone", () => {
    renderDialog({ ...appointment, clientPhone: null });

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it.each([
    [{ state: "pending" }, "Pendiente: recordale por WhatsApp"],
    [{ state: "push" }, "Pendiente: le llega una notificación el día anterior"],
    [{ state: "short_lead" }, "No aplica: reservado con menos de 48 h"],
    [
      {
        state: "sent",
        channel: "push",
        sentAt: new Date("2026-11-08T13:05:00Z"),
      },
      "Enviado por push el domingo 8 de noviembre a las 10:05",
    ],
    [
      {
        state: "sent",
        channel: "whatsapp_manual",
        sentAt: new Date("2026-11-08T21:30:00Z"),
      },
      "Enviado por WhatsApp el domingo 8 de noviembre a las 18:30",
    ],
  ] as const)("says the reminder state: %o", (reminder, text) => {
    renderDialog({ ...appointment, reminder });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("offers a WhatsApp reminder with the message written, and records it as sent", () => {
    const props = renderDialog(
      { ...appointment, reminder: { state: "pending" } },
      // The day before, 12:00 local.
      { now: new Date("2026-11-08T15:00:00Z") },
    );

    const link = screen.getByRole("link", { name: "Recordar por WhatsApp" });
    expect(link).toHaveAttribute(
      "href",
      `https://wa.me/5492984123456?text=${encodeURIComponent(
        "Hola Juan, te recuerdo tu turno de Corte mañana lunes 9 de noviembre a las 10:00 con Santi. ¿Confirmás? Respondé SÍ o NO PUEDO.",
      )}`,
    );
    expect(link).toHaveAttribute("target", "_blank");
    fireEvent.click(link);
    expect(props.onRemind).toHaveBeenCalledWith("b1");
  });

  it("never records a WhatsApp sent to a client with push, so the push still goes out", () => {
    const props = renderDialog({ ...appointment, reminder: { state: "push" } });

    fireEvent.click(
      screen.getByRole("link", { name: "Recordar por WhatsApp" }),
    );

    expect(props.onRemind).not.toHaveBeenCalled();
  });

  it("offers no WhatsApp reminder once one was sent", () => {
    renderDialog({
      ...appointment,
      reminder: {
        state: "sent",
        channel: "push",
        sentAt: new Date("2026-11-08T13:00:00Z"),
      },
    });

    expect(
      screen.queryByRole("link", { name: "Recordar por WhatsApp" }),
    ).not.toBeInTheDocument();
  });

  it("offers no reminder for a block", () => {
    renderDialog({
      ...appointment,
      kind: "block",
      clientName: null,
      service: null,
    });

    expect(
      screen.queryByRole("link", { name: "Recordar por WhatsApp" }),
    ).not.toBeInTheDocument();
  });

  it("asks for confirmation before cancelling", () => {
    const props = renderDialog(appointment);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar turno" }));
    expect(props.onCancelBooking).not.toHaveBeenCalled();
    expect(screen.getByText("¿Cancelar este turno?")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Sí, cancelar" }));

    expect(props.onCancelBooking).toHaveBeenCalledWith("b1", undefined);
  });

  it("offers a WhatsApp draft only after the cancellation succeeds", () => {
    const booking = { ...appointment, clientPhone: "011 15-1234-5678" };
    const props = renderDialog(booking);
    expect(
      screen.queryByRole("link", { name: "Avisar por WhatsApp" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar turno" }));
    fireEvent.change(screen.getByLabelText("Motivo (opcional)"), {
      target: { value: "  Cambio   de horario  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sí, cancelar" }));
    expect(props.onCancelBooking).toHaveBeenCalledWith(
      "b1",
      "Cambio de horario",
    );
    expect(
      screen.queryByRole("link", { name: "Avisar por WhatsApp" }),
    ).toBeNull();
  });

  it("shows a link validation error without cancelling, and accepts a corrected reason", () => {
    const props = renderDialog(appointment);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar turno" }));
    const reason = screen.getByLabelText("Motivo (opcional)");
    const confirm = screen.getByRole("button", { name: "Sí, cancelar" });
    fireEvent.change(reason, {
      target: { value: "Miralo en WWW.example.com" },
    });
    fireEvent.click(confirm);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "El motivo no puede tener links.",
    );
    expect(props.onCancelBooking).not.toHaveBeenCalled();

    fireEvent.change(reason, { target: { value: "Cambio de horario" } });
    fireEvent.click(confirm);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(props.onCancelBooking).toHaveBeenCalledWith(
      "b1",
      "Cambio de horario",
    );
  });

  it("shows the prepared link after success without an automatic notice", () => {
    renderDialog(
      { ...appointment, clientPhone: "011 15-1234-5678" },
      {
        cancellation: { noticeSent: false, reason: "Cambio de horario" },
      },
    );
    const link = screen.getByRole("link", { name: "Avisar por WhatsApp" });
    const url = new URL(link.getAttribute("href") ?? "");
    expect(url.origin + url.pathname).toBe("https://wa.me/5491112345678");
    expect(url.searchParams.get("text")).toContain("Motivo: Cambio de horario");
    expect(screen.queryByRole("button", { name: "Cancelar turno" })).toBeNull();
  });

  it("confirms an automatic notice without offering a duplicate manual send", () => {
    renderDialog(appointment, { cancellation: { noticeSent: true } });
    expect(
      screen.getByText("Le avisamos al cliente por WhatsApp."),
    ).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Avisar por WhatsApp" }),
    ).toBeNull();
  });

  it("does not offer a manual send without a phone", () => {
    renderDialog(
      { ...appointment, clientPhone: null },
      {
        cancellation: { noticeSent: false },
      },
    );
    expect(screen.getByText("Turno cancelado")).toBeVisible();
    expect(
      screen.queryByRole("link", { name: "Avisar por WhatsApp" }),
    ).toBeNull();
  });

  it("can back out of the confirmation", () => {
    const props = renderDialog(appointment);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar turno" }));
    fireEvent.click(screen.getByRole("button", { name: "No" }));

    expect(props.onCancelBooking).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Cancelar turno" }),
    ).toBeVisible();
  });

  it("uses block wording for a block and shows its note", () => {
    const props = renderDialog({
      ...appointment,
      id: "b2",
      kind: "block",
      note: "Trámite",
      clientName: null,
      clientPhone: null,
      service: null,
    });

    expect(screen.getByRole("heading", { name: "Bloqueo" })).toBeVisible();
    expect(screen.getByText("Trámite")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Quitar bloqueo" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, quitar" }));

    expect(props.onCancelBooking).toHaveBeenCalledWith("b2", undefined);
  });

  it("shows a server error inline", () => {
    renderDialog(appointment, { error: "Este turno ya no se puede cancelar" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Este turno ya no se puede cancelar",
    );
  });

  it("renders nothing when there is no booking", () => {
    renderDialog(null);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  describe("attendance", () => {
    const started = { now: z("13:05") };

    it("is not offered before the appointment starts", () => {
      renderDialog(appointment);

      expect(screen.queryByRole("button", { name: "Vino" })).toBeNull();
      expect(screen.queryByRole("button", { name: "No vino" })).toBeNull();
    });

    it("lets the barber mark a started appointment", () => {
      const props = renderDialog(appointment, started);

      expect(screen.getByText("Sin marcar")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "No vino" }));

      expect(props.onMarkAttendance).toHaveBeenCalledWith("b1", "no_show");
    });

    it("shows the marked state and lets the barber change it", () => {
      const props = renderDialog(
        { ...appointment, status: "completed" },
        started,
      );

      const came = screen.getByRole("button", { name: "Vino" });
      expect(came).toBeDisabled();
      expect(came).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "No vino" }));
      expect(props.onMarkAttendance).toHaveBeenCalledWith("b1", "no_show");
      // A finished appointment cannot be cancelled nor reminded.
      expect(
        screen.queryByRole("button", { name: "Cancelar turno" }),
      ).toBeNull();
      expect(
        screen.queryByRole("link", { name: "Recordar por WhatsApp" }),
      ).toBeNull();
    });

    it("is not offered for a cancelled booking, an unpaid hold or a block", () => {
      for (const booking of [
        { ...appointment, status: "cancelled" },
        { ...appointment, status: "pending_deposit" },
        { ...appointment, kind: "block" as const, clientName: null },
      ]) {
        const { unmount } = render(
          <BookingDialog
            booking={booking}
            timeZone={BA}
            now={z("13:05")}
            professionalName="Santi"
            isPending={false}
            isMarking={false}
            onCancelBooking={vi.fn()}
            onMarkAttendance={vi.fn()}
            onRemind={vi.fn()}
            onClose={vi.fn()}
          />,
        );
        expect(screen.queryByRole("button", { name: "Vino" })).toBeNull();
        unmount();
      }
    });

    it("disables both buttons while saving", () => {
      renderDialog(appointment, { ...started, isMarking: true });

      expect(screen.getByRole("button", { name: "Vino" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "No vino" })).toBeDisabled();
    });
  });
});
