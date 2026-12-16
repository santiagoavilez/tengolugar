import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { CopilotResult } from "../_components/copilot/agenda-copilot-answer";
import { AgendaCopilotContainer } from "../_components/copilot/agenda-copilot-container";

const {
  askSchedule,
  createAppointment,
  markAttendance,
  resolveCopilotAnswer,
  refreshAgenda,
  success,
  warning,
  failure,
} = vi.hoisted(() => ({
  resolveCopilotAnswer: vi.fn<(input: unknown) => Promise<void>>(),
  askSchedule: vi.fn<(input: unknown) => Promise<CopilotResult>>(),
  createAppointment:
    vi.fn<
      (
        input: unknown,
      ) => Promise<{ overlapWarning: boolean; id?: string; status?: string }>
    >(),
  markAttendance: vi.fn<(input: unknown) => Promise<unknown>>(),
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
      markAttendance: {
        mutationOptions: () => ({
          mutationFn: (input: unknown) => markAttendance(input),
        }),
      },
      resolveCopilotAnswer: {
        mutationOptions: () => ({
          mutationFn: (input: unknown) => resolveCopilotAnswer(input),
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

const scrollIntoView = vi.fn();
const savedMessage = "Listo, agendé el turno de Juan.";

beforeEach(() => {
  vi.resetAllMocks();
  // jsdom does not implement it.
  Element.prototype.scrollIntoView = scrollIntoView;
  askSchedule.mockResolvedValue(draft);
  createAppointment.mockResolvedValue({ overlapWarning: false });
  resolveCopilotAnswer.mockResolvedValue(undefined);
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

it("says to wait when the per-user hourly limit refuses the call", async () => {
  const tooMany = "Demasiados intentos. Probá de nuevo más tarde.";
  askSchedule.mockRejectedValueOnce(
    Object.assign(new Error(tooMany), { data: { code: "TOO_MANY_REQUESTS" } }),
  );
  renderCopilot();

  ask("agenda mañana");

  expect(await screen.findByText(tooMany)).toBeInTheDocument();
  expect(
    screen.queryByText(/No se pudo consultar el asistente/),
  ).not.toBeInTheDocument();
});

it("shows when the calls renew once the account hit its monthly cap", async () => {
  const limit =
    "Ya usaste el asistente incluido en tu plan este mes. Se renueva el 1.° del mes que viene.";
  askSchedule.mockRejectedValueOnce(
    Object.assign(new Error(limit), { data: { code: "TOO_MANY_REQUESTS" } }),
  );
  renderCopilot();

  ask("agenda mañana");

  expect(await screen.findByText(limit)).toBeInTheDocument();
  expect(
    screen.queryByText(/No se pudo consultar el asistente/),
  ).not.toBeInTheDocument();
});

it("says the assistant is off while the global monthly budget is spent", async () => {
  const off =
    "El asistente no está disponible por el momento. La agenda sigue funcionando.";
  askSchedule.mockRejectedValueOnce(
    Object.assign(new Error(off), { data: { code: "SERVICE_UNAVAILABLE" } }),
  );
  renderCopilot();

  ask("agenda mañana");

  expect(await screen.findByText(off)).toBeInTheDocument();
});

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
      screen.getByRole("button", { name: "Nueva conversación" }),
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

it("keeps earlier questions and answers above the new one, across a reopen", async () => {
  fireEvent.click(await renderDraft());
  const saved = await screen.findByText(savedMessage);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Nueva conversación" }),
    ).toBeEnabled(),
  );
  askSchedule.mockResolvedValueOnce({
    kind: "clarify",
    question: "¿A qué hora?",
  });

  ask("agendame a Ana");

  const latest = await screen.findByText("¿A qué hora?");
  expect(saved.compareDocumentPosition(latest)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  closePanel();
  openPanel();
  for (const text of [
    "agendame a Juan a las 22",
    savedMessage,
    "agendame a Ana",
    "¿A qué hora?",
  ])
    // The clarified question is also back in the field (a textarea's text).
    expect(
      screen.getByText(text, { ignore: "textarea, script, style" }),
    ).toBeInTheDocument();
});

it("keeps only the last card active and confirms that one", async () => {
  createAppointment.mockRejectedValueOnce(
    new Error("Ese horario ya está ocupado"),
  );
  fireEvent.click(await renderDraft());
  await screen.findByRole("alert");
  askSchedule.mockResolvedValueOnce({
    ...draft,
    proposal: { ...draft.proposal, clientName: "Ana" },
  });

  ask("agendame a Ana a las 22");
  // The old card cannot be confirmed even before the new answer arrives.
  expect(
    screen.queryByRole("button", { name: "Confirmar" }),
  ).not.toBeInTheDocument();

  await screen.findByRole("heading", { name: "Agendar a Ana" });
  expect(
    screen.getByRole("heading", { name: "Agendar a Juan" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Propuesta descartada.")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  expect(
    await screen.findByText("Listo, agendé el turno de Ana."),
  ).toBeInTheDocument();
  expect(createAppointment).toHaveBeenLastCalledWith(
    expect.objectContaining({ clientName: "Ana" }),
  );
  expect(createAppointment).toHaveBeenCalledTimes(2);
});

it("brings the last exchange into view when asked, answered and reopened", async () => {
  let answer: (result: CopilotResult) => void = () => undefined;
  askSchedule.mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  renderCopilot();
  ask("agendame a Juan a las 22");
  await screen.findByText("Consultando la agenda…");
  expect(scrollIntoView).toHaveBeenCalled();

  scrollIntoView.mockClear();
  answer(draft);
  await screen.findByRole("button", { name: "Confirmar" });
  expect(scrollIntoView).toHaveBeenCalled();

  closePanel();
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  scrollIntoView.mockClear();
  openPanel();
  expect(scrollIntoView).toHaveBeenCalled();
  expect(scrollIntoView.mock.contexts.at(-1)).toHaveTextContent(
    "agendame a Juan a las 22",
  );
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

it("shows the sent question, empties the field and keeps the cancelled card inactive", async () => {
  await renderDraft();

  expect(screen.getByText("agendame a Juan a las 22")).toBeInTheDocument();
  expect(field()).toHaveValue("");
  expect(screen.queryByText("Hola, ¿en qué te ayudo?")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  expect(await screen.findByText("Propuesta descartada.")).toBeInTheDocument();
  expect(screen.getByText("agendame a Juan a las 22")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Confirmar" }),
  ).not.toBeInTheDocument();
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

  await waitFor(() =>
    expect(
      screen.getAllByText(/No se pudo consultar el asistente/),
    ).toHaveLength(2),
  );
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

it("starts a day log from the third suggestion without sending it", () => {
  renderCopilot();

  fireEvent.click(screen.getByRole("button", { name: "Registrar el día" }));

  expect(field()).toHaveValue("Hoy hice ");
  expect(field()).toHaveFocus();
  expect(askSchedule).not.toHaveBeenCalled();
});

const restart = () =>
  screen.queryByRole("button", { name: "Nueva conversación" });
const greeting = () => screen.queryByText("Hola, ¿en qué te ayudo?");

it("starts a new conversation from a saved turn", async () => {
  renderCopilot();
  expect(restart()).not.toBeInTheDocument();
  ask("agendame a Juan a las 22");
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  await screen.findByText(savedMessage);

  fireEvent.click(screen.getByRole("button", { name: "Nueva conversación" }));

  expect(greeting()).toBeInTheDocument();
  expect(screen.queryByText(savedMessage)).not.toBeInTheDocument();
  expect(restart()).not.toBeInTheDocument();
});

it("a new conversation drops the returned question but keeps newer typing", async () => {
  askSchedule.mockResolvedValue({ kind: "clarify", question: "¿A qué hora?" });
  renderCopilot();
  ask("agendame a Juan");
  await waitFor(() => expect(field()).toHaveValue("agendame a Juan"));

  fireEvent.click(screen.getByRole("button", { name: "Nueva conversación" }));
  await waitFor(() =>
    expect(screen.queryByText("¿A qué hora?")).not.toBeInTheDocument(),
  );
  expect(greeting()).toBeInTheDocument();
  expect(field()).toHaveValue("");

  ask("agendame a Juan");
  await waitFor(() => expect(field()).toHaveValue("agendame a Juan"));
  fireEvent.change(field(), { target: { value: "agendame a Juan a las 15" } });
  fireEvent.click(screen.getByRole("button", { name: "Nueva conversación" }));

  expect(greeting()).toBeInTheDocument();
  expect(field()).toHaveValue("agendame a Juan a las 15");
});

it("does not start a new conversation while the turn is being saved", async () => {
  createAppointment.mockReturnValueOnce(new Promise(() => undefined));
  fireEvent.click(await renderDraft());
  await screen.findByRole("button", { name: "Guardando…" });

  expect(restart()).toBeDisabled();
});

it("keeps a typed draft when the booking suggestion is tapped", () => {
  renderCopilot();
  fireEvent.change(field(), { target: { value: "Agendame a Ana mañana" } });

  fireEvent.click(screen.getByRole("button", { name: "Agendar un cliente" }));

  expect(field()).toHaveValue("Agendame a Ana mañana");
  expect(field()).toHaveFocus();
});

const dayLog = {
  kind: "day_log",
  date: "2026-11-02",
  timezone: "America/Argentina/Buenos_Aires",
  services: [
    { id: "service-1", name: "Corte", durationMin: 30, price: 8000 },
    { id: "service-2", name: "Barba", durationMin: 20, price: 5000 },
  ],
  rows: [
    { clientName: "Juan", time: "10:00", serviceId: "service-1" },
    { clientName: "Pedro", time: "11:00", serviceId: "service-1" },
    { clientName: "Ana", time: "12:00", serviceId: null },
  ],
} satisfies CopilotResult;

async function renderDayLog() {
  askSchedule.mockResolvedValue(dayLog);
  renderCopilot();
  ask("Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12");
  return screen.findByRole("button", { name: "Confirmar" });
}

it("edits the day log and saves every row as a done visit only on confirmation", async () => {
  const confirm = await renderDayLog();
  // The service's price, one per row that has a service.
  expect(screen.getAllByText(/8\.000/)).toHaveLength(2);

  fireEvent.change(screen.getByLabelText("Cliente 2"), {
    target: { value: "Pedro Gómez" },
  });
  fireEvent.change(screen.getByLabelText("Teléfono de Pedro Gómez"), {
    target: { value: "11 5555 0000" },
  });
  fireEvent.change(screen.getByLabelText("Hora de Pedro Gómez"), {
    target: { value: "11:30" },
  });
  fireEvent.change(screen.getByLabelText("Servicio de Ana"), {
    target: { value: "service-2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Quitar a Juan" }));
  expect(createAppointment).not.toHaveBeenCalled();

  fireEvent.click(confirm);

  expect(
    await screen.findByText("Listo, registré 2 turnos realizados."),
  ).toBeInTheDocument();
  expect(createAppointment.mock.calls).toEqual([
    [
      {
        serviceId: "service-1",
        startsAt: new Date("2026-11-02T14:30:00Z"),
        clientName: "Pedro Gómez",
        clientPhone: "11 5555 0000",
        historical: true,
      },
    ],
    [
      {
        serviceId: "service-2",
        startsAt: new Date("2026-11-02T15:00:00Z"),
        clientName: "Ana",
        historical: true,
      },
    ],
  ]);
  expect(refreshAgenda).toHaveBeenCalledOnce();
});

it("keeps only the rows that failed, with their error, and saves them on a new confirmation", async () => {
  createAppointment
    .mockResolvedValueOnce({ overlapWarning: true })
    .mockRejectedValueOnce(new Error("Ese servicio está desactivado"));
  fireEvent.click(await renderDayLog());

  const alerts = await screen.findAllByRole("alert");
  expect(alerts.map((alert) => alert.textContent)).toEqual([
    "Ese servicio está desactivado",
    "Elegí el servicio",
  ]);
  expect(screen.getByText(/Se guardó 1 turno/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Cliente 3")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Cliente 1")).toHaveValue("Pedro");
  expect(createAppointment).toHaveBeenCalledTimes(2);
  expect(warning).toHaveBeenCalledExactlyOnceWith(
    "Alguna visita se superpone con otro turno o un horario bloqueado. Se guardó igual.",
    { position: "top-center" },
  );
  expect(refreshAgenda).toHaveBeenCalledOnce();

  fireEvent.change(screen.getByLabelText("Servicio de Ana"), {
    target: { value: "service-2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  expect(
    await screen.findByText("Listo, registré 3 turnos realizados."),
  ).toBeInTheDocument();
  expect(createAppointment).toHaveBeenCalledTimes(4);
});

it("discards an unconfirmed day log without writing", async () => {
  await renderDayLog();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  expect(await screen.findByText("Registro descartado.")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Confirmar" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Cliente 1")).not.toBeInTheDocument();
  expect(createAppointment).not.toHaveBeenCalled();
});

it("lets the field hold a whole day of clients", () => {
  renderCopilot();
  expect(field()).toHaveAttribute("maxLength", "500");
});

it("marks a visit that was already booked as done instead of only finding it", async () => {
  createAppointment.mockResolvedValue({
    id: "booking-1",
    status: "confirmed",
    overlapWarning: false,
  });
  markAttendance.mockResolvedValue({ id: "booking-1", status: "completed" });
  await renderDayLog();
  fireEvent.click(screen.getByRole("button", { name: "Quitar a Ana" }));
  fireEvent.click(screen.getByRole("button", { name: "Quitar a Pedro" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  expect(
    await screen.findByText("Listo, registré 1 turno realizado."),
  ).toBeInTheDocument();
  expect(markAttendance).toHaveBeenCalledExactlyOnceWith({
    id: "booking-1",
    status: "completed",
  });
});

it("keeps a booked visit in the table when it cannot be marked as done", async () => {
  createAppointment.mockResolvedValue({
    id: "booking-1",
    status: "confirmed",
    overlapWarning: false,
  });
  markAttendance.mockRejectedValue(
    new Error("La asistencia de este turno no se puede marcar"),
  );
  await renderDayLog();
  fireEvent.click(screen.getByRole("button", { name: "Quitar a Ana" }));
  fireEvent.click(screen.getByRole("button", { name: "Quitar a Pedro" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "La asistencia de este turno no se puede marcar",
  );
  expect(screen.getByLabelText("Cliente 1")).toHaveValue("Juan");
});

it("locks the table while the visits are being saved", async () => {
  createAppointment.mockReturnValue(new Promise(() => undefined));
  fireEvent.click(await renderDayLog());

  await waitFor(() =>
    expect(screen.getByLabelText("Cliente 2")).toBeDisabled(),
  );
  expect(screen.getByLabelText("Hora de Pedro")).toBeDisabled();
  expect(screen.getByLabelText("Servicio de Ana")).toBeDisabled();
  expect(screen.getByLabelText("Teléfono de Juan")).toBeDisabled();
});

// How each card ended, reported once per card with the id the server sent along.
const usageId = "123e4567-e89b-42d3-a456-426614174000";

it("reports a confirmed proposal", async () => {
  askSchedule.mockResolvedValue({ ...draft, usageId });
  fireEvent.click(await renderDraft());

  await screen.findByText(savedMessage);
  expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
    usageId,
    resolution: "confirmed",
  });
});

it("reports a cancelled proposal", async () => {
  askSchedule.mockResolvedValue({ ...draft, usageId });
  await renderDraft();

  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  await waitFor(() =>
    expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
      usageId,
      resolution: "cancelled",
    }),
  );
});

it("reports a card asked over as replaced, and a new conversation over a card as cancelled", async () => {
  askSchedule.mockResolvedValueOnce({ ...draft, usageId });
  await renderDraft();
  askSchedule.mockResolvedValueOnce({
    ...draft,
    usageId: "223e4567-e89b-42d3-a456-426614174000",
  });

  ask("agendame a Juan a las 21");
  await waitFor(() => expect(askSchedule).toHaveBeenCalledTimes(2));
  await screen.findByRole("button", { name: "Confirmar" });
  fireEvent.click(screen.getByRole("button", { name: "Nueva conversación" }));

  await waitFor(() =>
    expect(resolveCopilotAnswer.mock.calls).toEqual([
      [{ usageId, resolution: "replaced" }],
      [
        {
          usageId: "223e4567-e89b-42d3-a456-426614174000",
          resolution: "cancelled",
        },
      ],
    ]),
  );
});

it("reports a day log confirmed as the model wrote it, a phone added included", async () => {
  askSchedule.mockResolvedValue({
    ...dayLog,
    usageId,
    rows: dayLog.rows.map((row) => ({ ...row, serviceId: "service-1" })),
  });
  renderCopilot();
  ask("Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12");
  const confirm = await screen.findByRole("button", { name: "Confirmar" });
  fireEvent.change(screen.getByLabelText("Teléfono de Juan"), {
    target: { value: "11 5555 0000" },
  });

  fireEvent.click(confirm);

  await screen.findByText("Listo, registré 3 turnos realizados.");
  expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
    usageId,
    resolution: "confirmed",
  });
});

it("reports a day log corrected before confirming as edited", async () => {
  askSchedule.mockResolvedValue({ ...dayLog, usageId });
  renderCopilot();
  ask("Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12");
  const confirm = await screen.findByRole("button", { name: "Confirmar" });
  fireEvent.change(screen.getByLabelText("Hora de Pedro"), {
    target: { value: "11:30" },
  });
  fireEvent.change(screen.getByLabelText("Servicio de Ana"), {
    target: { value: "service-2" },
  });

  fireEvent.click(confirm);

  await screen.findByText("Listo, registré 3 turnos realizados.");
  expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
    usageId,
    resolution: "edited",
  });
});

it("reports nothing for a card without a usage id, and a failed report changes nothing", async () => {
  fireEvent.click(await renderDraft());
  await screen.findByText(savedMessage);
  expect(resolveCopilotAnswer).not.toHaveBeenCalled();

  cleanup();
  resolveCopilotAnswer.mockRejectedValue(new Error("down"));
  askSchedule.mockResolvedValue({ ...draft, usageId });
  await renderDraft();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  await waitFor(() => expect(resolveCopilotAnswer).toHaveBeenCalledOnce());
  expect(failure).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("reports a proposal whose save failed and was then cancelled as cancelled, not confirmed", async () => {
  askSchedule.mockResolvedValue({ ...draft, usageId });
  createAppointment.mockRejectedValue(new Error("Ese horario ya está ocupado"));
  fireEvent.click(await renderDraft());
  await screen.findByText("Ese horario ya está ocupado");

  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  await waitFor(() =>
    expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
      usageId,
      resolution: "cancelled",
    }),
  );
});

it("reports a day log that saved nothing and was then cancelled as cancelled", async () => {
  askSchedule.mockResolvedValue({ ...dayLog, usageId });
  createAppointment.mockRejectedValue(
    new Error("Ese servicio está desactivado"),
  );
  renderCopilot();
  ask("Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12");
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  await screen.findAllByText("Ese servicio está desactivado");

  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  await waitFor(() =>
    expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
      usageId,
      resolution: "cancelled",
    }),
  );
});

it("reports an untouched day log as confirmed even when the model padded a name", async () => {
  askSchedule.mockResolvedValue({
    ...dayLog,
    usageId,
    rows: [{ clientName: " Juan ", time: "10:00", serviceId: "service-1" }],
  });
  renderCopilot();
  ask("Hoy hice a Juan a las 10");

  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));

  await screen.findByText(/Listo, registré 1 turno/);
  expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
    usageId,
    resolution: "confirmed",
  });
});

it("reports a day log once, as edited, when a row fixed after a partial save completes it", async () => {
  askSchedule.mockResolvedValue({ ...dayLog, usageId });
  renderCopilot();
  ask("Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12");
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Elegí el servicio",
  );
  expect(resolveCopilotAnswer).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("Servicio de Ana"), {
    target: { value: "service-2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await screen.findByText("Listo, registré 3 turnos realizados.");
  expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
    usageId,
    resolution: "edited",
  });
});

it("reports a day log retried untouched after a failed row as confirmed", async () => {
  askSchedule.mockResolvedValue({
    ...dayLog,
    usageId,
    rows: dayLog.rows.map((row) => ({ ...row, serviceId: "service-1" })),
  });
  createAppointment
    .mockResolvedValueOnce({ overlapWarning: false })
    .mockRejectedValueOnce(new Error("Se cortó la conexión"));
  renderCopilot();
  ask("Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12");
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  await screen.findByText("Se cortó la conexión");

  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await screen.findByText("Listo, registré 3 turnos realizados.");
  expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
    usageId,
    resolution: "confirmed",
  });
});

it("reports a day log cancelled after a partial save as edited", async () => {
  askSchedule.mockResolvedValue({ ...dayLog, usageId });
  renderCopilot();
  ask("Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12");
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Elegí el servicio",
  );

  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

  await waitFor(() =>
    expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
      usageId,
      resolution: "edited",
    }),
  );
});

it("reports a confirmed proposal even when the copilot unmounts while it saves", async () => {
  askSchedule.mockResolvedValue({ ...draft, usageId });
  let save = (_: { overlapWarning: boolean }) => undefined as void;
  createAppointment.mockReturnValue(
    new Promise((resolve) => {
      save = resolve;
    }),
  );
  fireEvent.click(await renderDraft());
  await waitFor(() => expect(createAppointment).toHaveBeenCalledOnce());

  cleanup();
  save({ overlapWarning: false });

  await waitFor(() =>
    expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
      usageId,
      resolution: "confirmed",
    }),
  );
});

it("reports a day log as confirmed when a change that never saved was undone", async () => {
  askSchedule.mockResolvedValue({
    ...dayLog,
    usageId,
    rows: [{ clientName: "Juan", time: "10:00", serviceId: "service-1" }],
  });
  renderCopilot();
  ask("Hoy hice a Juan a las 10");
  fireEvent.change(await screen.findByLabelText("Cliente 1"), {
    target: { value: "" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Ingresá el nombre del cliente",
  );

  fireEvent.change(screen.getByLabelText("Cliente 1"), {
    target: { value: "Juan" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));

  await screen.findByText(/Listo, registré 1 turno/);
  expect(resolveCopilotAnswer).toHaveBeenCalledExactlyOnceWith({
    usageId,
    resolution: "confirmed",
  });
});
