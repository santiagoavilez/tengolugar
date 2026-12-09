import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { CopilotProposal } from "../_components/copilot/copilot-proposal";

const proposal = {
  clientName: "Juan",
  startsAt: new Date("2026-11-03T01:00:00Z"),
  endsAt: new Date("2026-11-03T02:00:00Z"),
  timezone: "America/Argentina/Buenos_Aires",
  serviceId: "service-1",
  serviceName: "Corte",
  durationMin: 60,
  price: 12500,
  serviceDefaulted: false,
  historical: false,
};

type Props = Parameters<typeof CopilotProposal>[0];

const renderProposal = ({
  proposal: shown = proposal,
  ...actions
}: Partial<Props["actions"]> & Partial<Pick<Props, "proposal">> = {}) => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <CopilotProposal
      proposal={shown}
      actions={{ pending: false, onConfirm, onCancel, ...actions }}
    />,
  );
  return { onConfirm, onCancel };
};

it("shows the client, full local date, time, service, duration and whole-peso price", () => {
  renderProposal();

  expect(
    screen.getByRole("heading", { name: "Agendar a Juan" }),
  ).toBeInTheDocument();
  const [when, service, price] = screen.getAllByRole("definition");
  expect(when).toHaveTextContent("lunes, 2 de noviembre de 2026 a las 22:00");
  expect(service).toHaveTextContent("Corte · 1 h");
  expect(price).toHaveTextContent(/^\$\s*12\.500$/);
  expect(
    screen.queryByText("Servicio elegido por defecto"),
  ).not.toBeInTheDocument();
});

it("explains a defaulted service", () => {
  renderProposal({ proposal: { ...proposal, serviceDefaulted: true } });

  expect(screen.getByText("Servicio elegido por defecto")).toBeInTheDocument();
});

it("explains that a historical turn will be recorded as completed", () => {
  renderProposal({ proposal: { ...proposal, historical: true } });

  expect(
    screen.getByRole("heading", {
      name: "Registrar turno ya realizado de Juan",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Quedará como turno completado."),
  ).toBeInTheDocument();
});

it("offers explicit confirmation and cancellation", () => {
  const { onConfirm, onCancel } = renderProposal();

  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  expect(onConfirm).toHaveBeenCalledOnce();
  expect(onCancel).toHaveBeenCalledOnce();
});

it("shows progress and disables both actions while saving", () => {
  const { onConfirm, onCancel } = renderProposal({ pending: true });
  const confirm = screen.getByRole("button", { name: "Guardando…" });
  const cancel = screen.getByRole("button", { name: "Cancelar" });

  expect(confirm).toBeDisabled();
  expect(cancel).toBeDisabled();
  fireEvent.click(confirm);
  fireEvent.click(cancel);
  expect(onConfirm).not.toHaveBeenCalled();
  expect(onCancel).not.toHaveBeenCalled();
});

it("announces a saving error without hiding the actions", () => {
  renderProposal({ error: "Ese horario ya está ocupado" });

  expect(screen.getByRole("alert")).toHaveTextContent(
    "Ese horario ya está ocupado",
  );
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();
});

it("shows a discarded proposal without actions or promises", () => {
  render(<CopilotProposal proposal={{ ...proposal, historical: true }} />);

  expect(screen.getByText("Propuesta descartada.")).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(
    screen.queryByText("Quedará como turno completado."),
  ).not.toBeInTheDocument();
});
