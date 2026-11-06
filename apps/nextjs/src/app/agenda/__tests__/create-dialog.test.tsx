import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CreateDialog } from "../_components/day/create-dialog";

const BA = "America/Argentina/Buenos_Aires";
const z = (hhmm: string) => new Date(`2026-11-09T${hhmm}:00Z`);
const SERVICES = [
  { id: "s1", name: "Corte", durationMin: 30 },
  { id: "s2", name: "Barba", durationMin: 90 },
];

const renderDialog = (
  over: Partial<Parameters<typeof CreateDialog>[0]> = {},
) => {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    start: z("13:00"), // 10:00 local
    date: "2026-11-09",
    timeZone: BA,
    stepMin: 30,
    services: SERVICES,
    openRanges: [{ startsAt: z("12:00"), endsAt: z("16:00") }],
    isPending: false,
    onSubmitAppointment: vi.fn(),
    onSubmitBlock: vi.fn(),
    onClearError: vi.fn(),
    ...over,
  };
  render(<CreateDialog {...props} />);
  return props;
};

describe("create dialog", () => {
  it("loads an appointment with the first service preselected and the tapped hour", () => {
    const props = renderDialog();

    expect(screen.getByLabelText("Hora de inicio")).toHaveValue("10:00");
    fireEvent.change(screen.getByLabelText("Nombre del cliente"), {
      target: { value: " Juan " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar turno" }));

    expect(props.onSubmitAppointment).toHaveBeenCalledWith({
      serviceId: "s1",
      startsAt: z("13:00"),
      clientName: "Juan",
      clientPhone: undefined,
    });
  });

  it("sends the chosen service, edited time and phone", () => {
    const props = renderDialog();

    fireEvent.click(screen.getByLabelText(/Barba/));
    fireEvent.change(screen.getByLabelText("Hora de inicio"), {
      target: { value: "10:30" },
    });
    fireEvent.change(screen.getByLabelText("Nombre del cliente"), {
      target: { value: "Ana" },
    });
    fireEvent.change(screen.getByLabelText("WhatsApp (opcional)"), {
      target: { value: "5492984123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar turno" }));

    expect(props.onSubmitAppointment).toHaveBeenCalledWith({
      serviceId: "s2",
      startsAt: z("13:30"),
      clientName: "Ana",
      clientPhone: "5492984123456",
    });
  });

  it("requires the client name", () => {
    const props = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Guardar turno" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ingresá el nombre del cliente",
    );
    expect(props.onSubmitAppointment).not.toHaveBeenCalled();
  });

  it("blocks time with a duration chip and an optional note", () => {
    const props = renderDialog();

    fireEvent.click(screen.getByRole("tab", { name: "Bloquear" }));
    fireEvent.click(screen.getByRole("button", { name: "1 h" }));
    fireEvent.change(screen.getByLabelText("Nota (opcional)"), {
      target: { value: "Banco" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Bloquear horario" }));

    expect(props.onSubmitBlock).toHaveBeenCalledWith({
      startsAt: z("13:00"),
      endsAt: z("14:00"),
      note: "Banco",
    });
  });

  it("'Resto del día' blocks until the end of the local day", () => {
    const props = renderDialog();

    fireEvent.click(screen.getByRole("tab", { name: "Bloquear" }));
    fireEvent.click(screen.getByRole("button", { name: "Resto del día" }));
    fireEvent.click(screen.getByRole("button", { name: "Bloquear horario" }));

    expect(props.onSubmitBlock).toHaveBeenCalledWith({
      startsAt: z("13:00"),
      endsAt: new Date("2026-11-10T03:00:00Z"),
      note: undefined,
    });
  });

  it("warns, without blocking, when the slot is outside the open hours", () => {
    const props = renderDialog({ start: z("19:00") }); // 16:00 local, closed

    expect(screen.getByText(/fuera de tu horario de atención/i)).toBeVisible();
    fireEvent.change(screen.getByLabelText("Nombre del cliente"), {
      target: { value: "Ana" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar turno" }));
    expect(props.onSubmitAppointment).toHaveBeenCalled();
  });

  it("does not warn inside the open hours", () => {
    renderDialog();

    expect(
      screen.queryByText(/fuera de tu horario de atención/i),
    ).not.toBeInTheDocument();
  });

  it("explains that a service is needed, links to Servicios, and still blocks", () => {
    const props = renderDialog({ services: [] });

    expect(screen.getByText(/al menos un servicio activo/i)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Crear un servicio" }),
    ).toHaveAttribute("href", "/agenda/servicios");
    fireEvent.click(screen.getByRole("tab", { name: "Bloquear" }));
    fireEvent.click(screen.getByRole("button", { name: "Bloquear horario" }));
    expect(props.onSubmitBlock).toHaveBeenCalled();
  });

  it("asks to clear the server error when the tab changes", () => {
    const props = renderDialog({ error: "Ese horario ya está ocupado" });

    fireEvent.click(screen.getByRole("tab", { name: "Bloquear" }));

    expect(props.onClearError).toHaveBeenCalledTimes(1);
  });

  it("does not clear anything when the active tab is clicked again", () => {
    const props = renderDialog({ error: "Ese horario ya está ocupado" });

    fireEvent.click(screen.getByRole("tab", { name: "Cargar turno" }));

    expect(props.onClearError).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ese horario ya está ocupado",
    );
  });

  it("shows a server error such as a taken slot inline", () => {
    renderDialog({ error: "Ese horario ya está ocupado" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ese horario ya está ocupado",
    );
  });
});
