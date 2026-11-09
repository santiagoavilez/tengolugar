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
    isPending: false,
    onCancelBooking: vi.fn(),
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

  it("says whether the client gets the push reminder, so the barber knows to write", () => {
    renderDialog({ ...appointment, reminder: "none" });
    expect(
      screen.getByText("No pidió aviso: recordale por WhatsApp"),
    ).toBeInTheDocument();
  });

  it("says when the push reminder is on its way", () => {
    renderDialog({ ...appointment, reminder: "on" });
    expect(
      screen.getByText("Le llega una notificación la noche anterior"),
    ).toBeInTheDocument();
  });

  it("offers a WhatsApp reminder with the message already written", () => {
    renderDialog(appointment);

    const link = screen.getByRole("link", { name: "Recordar por WhatsApp" });
    expect(link).toHaveAttribute(
      "href",
      `https://wa.me/5492984123456?text=${encodeURIComponent(
        "Hola Juan! Te recuerdo tu turno de Corte el lunes 9 de noviembre a las 10:00. Te espero!",
      )}`,
    );
    expect(link).toHaveAttribute("target", "_blank");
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

    expect(props.onCancelBooking).toHaveBeenCalledWith("b1");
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

    expect(props.onCancelBooking).toHaveBeenCalledWith("b2");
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
});
