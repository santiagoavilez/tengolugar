import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { CopilotResult } from "../_components/agenda-copilot-answer";
import { AgendaCopilotContainer } from "../_components/agenda-copilot-container";

const { askSchedule, createAppointment, refreshAgenda, success, warning } =
  vi.hoisted(() => ({
    askSchedule: vi.fn<(input: unknown) => Promise<CopilotResult>>(),
    createAppointment:
      vi.fn<(input: unknown) => Promise<{ overlapWarning: boolean }>>(),
    refreshAgenda: vi.fn<() => Promise<void>>(),
    success: vi.fn(),
    warning: vi.fn(),
  }));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    booking: {
      askSchedule: {
        mutationOptions: () => ({
          mutationFn: (input: unknown) => askSchedule(input),
        }),
      },
      createAppointment: {
        mutationOptions: (options: object) => ({
          ...options,
          mutationFn: (input: unknown) => createAppointment(input),
        }),
      },
    },
  }),
}));
vi.mock("../_components/use-refresh-agenda", () => ({
  useRefreshAgenda: () => refreshAgenda,
}));
vi.mock("@acme/ui/toast", () => ({ toast: { success, warning } }));

const draft = {
  kind: "proposal",
  proposal: {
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
  },
} satisfies CopilotResult;

const savedMessage = "Listo, agendé el turno de Juan.";

beforeEach(() => {
  vi.resetAllMocks();
  askSchedule.mockResolvedValue(draft);
  createAppointment.mockResolvedValue({ overlapWarning: false });
  refreshAgenda.mockResolvedValue(undefined);
});

function ask(prompt: string) {
  fireEvent.change(screen.getByLabelText("Consulta sobre la agenda"), {
    target: { value: prompt },
  });
  fireEvent.click(screen.getByRole("button", { name: "Consultar" }));
}

function renderCopilot() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AgendaCopilotContainer />
    </QueryClientProvider>,
  );
}

function renderDraft() {
  renderCopilot();
  ask("agendame a Juan a las 22");
  return screen.findByRole("button", { name: "Confirmar" });
}

it("wires the askSchedule mutation and reports a lookup failure", async () => {
  askSchedule.mockRejectedValueOnce(new Error("Unavailable"));
  renderCopilot();

  ask("agenda mañana");

  expect(
    await screen.findByText(/No se pudo consultar el asistente/),
  ).toBeInTheDocument();
  expect(askSchedule).toHaveBeenCalledExactlyOnceWith({
    prompt: "agenda mañana",
  });
  expect(createAppointment).not.toHaveBeenCalled();
});

it("writes only on confirmation, uses the proposal values, and refreshes the agenda", async () => {
  const confirm = await renderDraft();
  expect(createAppointment).not.toHaveBeenCalled();
  expect(refreshAgenda).not.toHaveBeenCalled();

  fireEvent.click(confirm);

  expect(await screen.findByText(savedMessage)).toBeInTheDocument();
  expect(createAppointment).toHaveBeenCalledExactlyOnceWith({
    clientName: draft.proposal.clientName,
    serviceId: draft.proposal.serviceId,
    startsAt: draft.proposal.startsAt,
    historical: false,
  });
  expect(success).toHaveBeenCalledExactlyOnceWith("Turno cargado");
  expect(refreshAgenda).toHaveBeenCalledOnce();
  expect(
    screen.queryByRole("button", { name: "Confirmar" }),
  ).not.toBeInTheDocument();
});

it("preserves the existing warning for a saved appointment that overlaps", async () => {
  createAppointment.mockResolvedValueOnce({ overlapWarning: true });
  fireEvent.click(await renderDraft());

  expect(await screen.findByText(savedMessage)).toBeInTheDocument();
  expect(warning).toHaveBeenCalledExactlyOnceWith(
    "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
  );
});

it("discards an unconfirmed proposal without writing", async () => {
  await renderDraft();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Confirmar" }),
    ).not.toBeInTheDocument(),
  );
  expect(createAppointment).not.toHaveBeenCalled();
  expect(refreshAgenda).not.toHaveBeenCalled();
});

it("does not submit another question while the turn is being saved", async () => {
  createAppointment.mockReturnValueOnce(new Promise(() => undefined));
  fireEvent.click(await renderDraft());
  expect(
    await screen.findByRole("button", { name: "Guardando…" }),
  ).toBeDisabled();

  ask("otra consulta");

  expect(askSchedule).toHaveBeenCalledOnce();
  expect(createAppointment).toHaveBeenCalledOnce();
});

it("keeps a failed proposal with the server error until it is cancelled", async () => {
  createAppointment.mockRejectedValueOnce(
    new Error("Ese horario ya está ocupado"),
  );
  fireEvent.click(await renderDraft());

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Ese horario ya está ocupado",
  );
  expect(
    screen.getByRole("heading", { name: "Agendar a Juan" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
  expect(success).not.toHaveBeenCalled();
  expect(refreshAgenda).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  ask("agendame a Juan a las 22");

  expect(
    await screen.findByRole("button", { name: "Confirmar" }),
  ).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("asks to confirm again as a finished visit when it ended while the card was open", async () => {
  createAppointment.mockRejectedValueOnce(
    Object.assign(new Error("Revisá los datos y confirmá de nuevo."), {
      data: { code: "UNPROCESSABLE_CONTENT" },
    }),
  );
  fireEvent.click(await renderDraft());

  expect(
    await screen.findByRole("heading", {
      name: "Registrar turno ya realizado de Juan",
    }),
  ).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("confirmá de nuevo");
  expect(createAppointment).toHaveBeenCalledOnce();
  expect(success).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  expect(await screen.findByText(savedMessage)).toBeInTheDocument();
  expect(createAppointment).toHaveBeenLastCalledWith(
    expect.objectContaining({ historical: true }),
  );

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Consultar" })).toBeEnabled(),
  );
  ask("agendame a Juan a las 22");
  expect(
    await screen.findByRole("heading", { name: "Agendar a Juan" }),
  ).toBeInTheDocument();
});

it("keeps a future card when saving fails because the account is unavailable", async () => {
  createAppointment.mockRejectedValueOnce(
    Object.assign(new Error("Todavía no creaste tu cuenta"), {
      data: { code: "PRECONDITION_FAILED" },
    }),
  );
  fireEvent.click(await renderDraft());

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Todavía no creaste tu cuenta",
  );
  expect(
    screen.getByRole("heading", { name: "Agendar a Juan" }),
  ).toBeInTheDocument();
});

it("removes the previous confirmation when a new question is asked", async () => {
  fireEvent.click(await renderDraft());
  expect(await screen.findByText(savedMessage)).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Consultar" })).toBeEnabled(),
  );
  askSchedule.mockResolvedValueOnce({
    kind: "clarify",
    question: "¿A qué hora?",
  });

  ask("agendame a Juan");

  expect(await screen.findByText("¿A qué hora?")).toBeInTheDocument();
  expect(screen.queryByText(savedMessage)).not.toBeInTheDocument();
});
