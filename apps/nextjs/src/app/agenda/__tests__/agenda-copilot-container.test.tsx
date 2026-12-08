import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { CopilotResult } from "../_components/copilot/agenda-copilot-answer";
import { AgendaCopilotContainer } from "../_components/copilot/agenda-copilot-container";

const {
  askSchedule,
  createAppointment,
  refreshAgenda,
  success,
  warning,
  failure,
} = vi.hoisted(() => ({
  askSchedule: vi.fn<(input: unknown) => Promise<CopilotResult>>(),
  createAppointment:
    vi.fn<(input: unknown) => Promise<{ overlapWarning: boolean }>>(),
  refreshAgenda: vi.fn<() => Promise<void>>(),
  success: vi.fn(),
  warning: vi.fn(),
  failure: vi.fn(),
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
vi.mock("@acme/ui/toast", () => ({
  toast: { success, warning, error: failure },
}));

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

const openPanel = () =>
  fireEvent.click(screen.getByRole("button", { name: "Abrir asistente" }));
const closePanel = () =>
  fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
const field = () => screen.getByLabelText("Consulta sobre la agenda");

function ask(prompt: string) {
  fireEvent.change(field(), {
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
  openPanel();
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
  // The panel already says it; the toast would cover the field.
  expect(success).not.toHaveBeenCalled();
  expect(refreshAgenda).toHaveBeenCalledOnce();
  expect(
    screen.queryByRole("button", { name: "Confirmar" }),
  ).not.toBeInTheDocument();
});

it("announces the saved turn with a toast when the panel was closed meanwhile", async () => {
  let save: (booking: { overlapWarning: boolean }) => void = () => undefined;
  createAppointment.mockReturnValueOnce(
    new Promise((resolve) => {
      save = resolve;
    }),
  );
  fireEvent.click(await renderDraft());
  await screen.findByRole("button", { name: "Guardando…" });

  closePanel();
  save({ overlapWarning: false });

  await waitFor(() =>
    expect(success).toHaveBeenCalledExactlyOnceWith("Turno cargado"),
  );
});

it("announces a failed save with a toast when the panel was closed meanwhile", async () => {
  let fail: (error: Error) => void = () => undefined;
  createAppointment.mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = reject;
    }),
  );
  fireEvent.click(await renderDraft());
  await screen.findByRole("button", { name: "Guardando…" });

  closePanel();
  fail(new Error("Ese horario ya está ocupado"));

  await waitFor(() =>
    expect(failure).toHaveBeenCalledExactlyOnceWith("No se guardó el turno", {
      description: "Ese horario ya está ocupado",
    }),
  );
  openPanel();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Ese horario ya está ocupado",
  );
  expect(screen.getByRole("button", { name: "Confirmar" })).toBeEnabled();
});

it("preserves the existing warning for a saved appointment that overlaps", async () => {
  createAppointment.mockResolvedValueOnce({ overlapWarning: true });
  fireEvent.click(await renderDraft());

  expect(await screen.findByText(savedMessage)).toBeInTheDocument();
  expect(warning).toHaveBeenCalledExactlyOnceWith(
    "La visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
    { position: "top-center" },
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
  expect(failure).not.toHaveBeenCalled();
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
    expect(
      screen.getByRole("button", { name: "Volver al inicio" }),
    ).toBeEnabled(),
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
    expect(
      screen.getByRole("button", { name: "Volver al inicio" }),
    ).toBeEnabled(),
  );
  askSchedule.mockResolvedValueOnce({
    kind: "clarify",
    question: "¿A qué hora?",
  });

  ask("agendame a Juan");

  expect(await screen.findByText("¿A qué hora?")).toBeInTheDocument();
  expect(screen.queryByText(savedMessage)).not.toBeInTheDocument();
});

it("keeps the typed draft when the panel is closed and reopened", async () => {
  renderCopilot();
  fireEvent.change(field(), { target: { value: "Agendame a Ju" } });

  closePanel();
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(screen.getByRole("button", { name: "Abrir asistente" })).toHaveFocus();
  openPanel();

  expect(field()).toHaveValue("Agendame a Ju");
  expect(askSchedule).not.toHaveBeenCalled();
});

it("keeps an unconfirmed card across a reopen without focusing Confirmar", async () => {
  await renderDraft();

  closePanel();
  openPanel();

  expect(screen.getByText("agendame a Juan a las 22")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Confirmar" })).not.toHaveFocus();
  expect(screen.getByRole("dialog")).toHaveFocus();
  expect(createAppointment).not.toHaveBeenCalled();
});

it("shows the sent question, empties the field and returns to the greeting on cancel", async () => {
  await renderDraft();

  expect(screen.getByText("agendame a Juan a las 22")).toBeInTheDocument();
  expect(field()).toHaveValue("");
  expect(screen.queryByText("Hola, ¿en qué te ayudo?")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  expect(
    await screen.findByText("Hola, ¿en qué te ayudo?"),
  ).toBeInTheDocument();
});

// Each request stands alone for the model, so the professional completes the
// same sentence instead of answering only the missing part.
it("returns the question to the field when the copilot asks for more", async () => {
  askSchedule.mockResolvedValueOnce({
    kind: "clarify",
    question: "¿A qué hora?",
  });
  renderCopilot();

  ask("agendame a Juan");

  expect(await screen.findByText("¿A qué hora?")).toBeInTheDocument();
  await waitFor(() => expect(field()).toHaveValue("agendame a Juan"));
});

it("returns the question after a failure, unless something new was typed", async () => {
  let fail: (error: Error) => void = () => undefined;
  askSchedule.mockRejectedValueOnce(new Error("Unavailable"));
  renderCopilot();
  ask("agenda mañana");
  await screen.findByText(/No se pudo consultar el asistente/);
  await waitFor(() => expect(field()).toHaveValue("agenda mañana"));

  askSchedule.mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = reject;
    }),
  );
  ask("agenda del lunes");
  await waitFor(() => expect(askSchedule).toHaveBeenCalledTimes(2));
  fireEvent.change(field(), { target: { value: "otra cosa" } });
  fail(new Error("Unavailable"));

  await screen.findByText(/No se pudo consultar el asistente/);
  expect(field()).toHaveValue("otra cosa");
});

it("asks for tomorrow from the first suggestion", async () => {
  renderCopilot();

  fireEvent.click(
    screen.getByRole("button", { name: "¿Cómo tengo la agenda mañana?" }),
  );

  await waitFor(() =>
    expect(askSchedule).toHaveBeenCalledExactlyOnceWith({
      prompt: "¿Cómo tengo la agenda mañana?",
    }),
  );
});

it("starts a booking request from the second suggestion without sending it", () => {
  renderCopilot();

  fireEvent.click(screen.getByRole("button", { name: "Agendar un cliente" }));

  expect(field()).toHaveValue("Agendame a ");
  expect(field()).toHaveFocus();
  expect(askSchedule).not.toHaveBeenCalled();
});

const back = () => screen.queryByRole("button", { name: "Volver al inicio" });
const greeting = () => screen.queryByText("Hola, ¿en qué te ayudo?");

it("goes back to the greeting from a saved turn", async () => {
  renderCopilot();
  expect(back()).not.toBeInTheDocument();
  ask("agendame a Juan a las 22");
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  await screen.findByText(savedMessage);

  fireEvent.click(screen.getByRole("button", { name: "Volver al inicio" }));

  expect(greeting()).toBeInTheDocument();
  expect(screen.queryByText(savedMessage)).not.toBeInTheDocument();
  expect(back()).not.toBeInTheDocument();
});

it("going back drops the returned question but keeps newer typing", async () => {
  askSchedule.mockResolvedValue({ kind: "clarify", question: "¿A qué hora?" });
  renderCopilot();
  ask("agendame a Juan");
  await waitFor(() => expect(field()).toHaveValue("agendame a Juan"));

  fireEvent.click(screen.getByRole("button", { name: "Volver al inicio" }));
  await waitFor(() =>
    expect(screen.queryByText("¿A qué hora?")).not.toBeInTheDocument(),
  );
  expect(greeting()).toBeInTheDocument();
  expect(field()).toHaveValue("");

  ask("agendame a Juan");
  await waitFor(() => expect(field()).toHaveValue("agendame a Juan"));
  fireEvent.change(field(), { target: { value: "agendame a Juan a las 15" } });
  fireEvent.click(screen.getByRole("button", { name: "Volver al inicio" }));

  expect(greeting()).toBeInTheDocument();
  expect(field()).toHaveValue("agendame a Juan a las 15");
});

it("does not go back while the turn is being saved", async () => {
  createAppointment.mockReturnValueOnce(new Promise(() => undefined));
  fireEvent.click(await renderDraft());
  await screen.findByRole("button", { name: "Guardando…" });

  expect(back()).toBeDisabled();
});

it("keeps a typed draft when the booking suggestion is tapped", () => {
  renderCopilot();
  fireEvent.change(field(), { target: { value: "Agendame a Ana mañana" } });

  fireEvent.click(screen.getByRole("button", { name: "Agendar un cliente" }));

  expect(field()).toHaveValue("Agendame a Ana mañana");
  expect(field()).toHaveFocus();
});
