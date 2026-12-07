import { describe, expect, it, vi } from "vitest";

import { createAgendaCopilot } from "../agenda-copilot";

const scope = {
  accountId: "account-a",
  professionalId: "professional-a",
  timezone: "America/Argentina/Buenos_Aires",
};
const proposalArgs = JSON.stringify({
  clientName: "  Juan  ",
  date: "2026-11-02",
  time: "20:00",
  serviceName: null,
});
const proposalCall = { name: "propose_appointment", arguments: proposalArgs };
const scheduleCall = {
  name: "get_schedule",
  arguments: '{"date":"2026-11-02"}',
};

describe("agenda copilot", () => {
  it.each([
    '{"date":"2026-11-02","accountId":"account-b"}',
    '{"date":"2026-11-02","professionalId":"professional-b"}',
    '{"date":"2026-02-30"}',
  ])("rejects invalid tool arguments before any day read: %s", async (args) => {
    const day = vi.fn();
    const ask = createAgendaCopilot({
      select: () =>
        Promise.resolve({ calls: [{ name: "get_schedule", arguments: args }] }),
      day,
      services: vi.fn(),
    });

    await expect(ask(scope, "agenda mañana")).rejects.toBeDefined();
    expect(day).not.toHaveBeenCalled();
  });

  it("clarifies requests without a selected date and does not read bookings", async () => {
    const day = vi.fn();
    const ask = createAgendaCopilot({
      select: () => Promise.resolve({ calls: [] }),
      day,
      services: vi.fn(),
    });

    await expect(ask(scope, "¿Tengo agenda?")).resolves.toEqual({
      kind: "clarify",
    });
    expect(day).not.toHaveBeenCalled();
  });

  it("reads only the server-selected professional and projects the day", async () => {
    const select = vi.fn().mockResolvedValue({
      calls: [scheduleCall],
    });
    const services = vi.fn();
    const day = vi.fn().mockResolvedValue({
      bookings: [
        {
          startsAt: new Date("2026-11-02T13:00:00Z"),
          endsAt: new Date("2026-11-02T14:00:00Z"),
          kind: "appointment",
          status: "confirmed",
          clientName: "Synthetic name",
          clientPhone: "00000000",
          note: "private",
          service: { id: "synthetic-service", name: "Barba", durationMin: 60 },
        },
      ],
    });
    const ask = createAgendaCopilot({
      select,
      day,
      services,
      now: () => new Date("2026-11-02T01:00:00Z"),
    });

    expect(await ask(scope, "¿Cómo tengo la agenda mañana?")).toEqual({
      kind: "schedule",
      date: "2026-11-02",
      timezone: scope.timezone,
      bookings: [
        {
          startsAt: new Date("2026-11-02T13:00:00Z"),
          endsAt: new Date("2026-11-02T14:00:00Z"),
          kind: "appointment",
          status: "confirmed",
          serviceName: "Barba",
        },
      ],
    });
    expect(day).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "professional-a",
      "2026-11-02",
    );
    expect(services).not.toHaveBeenCalled();
    expect(select).toHaveBeenCalledExactlyOnceWith(
      "¿Cómo tengo la agenda mañana?",
      "2026-11-01",
    );
  });

  it("proposes with only the caller's services and exposes only draft fields", async () => {
    const day = vi.fn();
    const services = vi.fn().mockResolvedValue([
      {
        id: "synthetic-service",
        name: "Corte",
        durationMin: 30,
        price: 8000,
        uses: 3,
        accountId: "account-a",
      },
    ]);
    const ask = createAgendaCopilot({
      select: () => Promise.resolve({ calls: [proposalCall] }),
      day,
      services,
      now: () => new Date("2026-11-02T22:00:00Z"),
    });

    await expect(ask(scope, "Agendame a Juan hoy a las 20")).resolves.toEqual({
      kind: "proposal",
      proposal: {
        clientName: "Juan",
        startsAt: new Date("2026-11-02T23:00:00Z"),
        endsAt: new Date("2026-11-02T23:30:00Z"),
        timezone: scope.timezone,
        serviceId: "synthetic-service",
        serviceName: "Corte",
        durationMin: 30,
        price: 8000,
        serviceDefaulted: true,
        historical: false,
      },
    });
    expect(services).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "professional-a",
    );
    expect(day).not.toHaveBeenCalled();
  });

  it.each([
    ["two calls", [proposalCall, scheduleCall]],
    ["unknown tool", [{ ...proposalCall, name: "create_appointment" }]],
  ] as const)("rejects %s before reading tenant data", async (_, calls) => {
    const day = vi.fn();
    const services = vi.fn();
    const ask = createAgendaCopilot({
      select: () => Promise.resolve({ calls: [...calls] }),
      day,
      services,
    });

    await expect(ask(scope, "Agendame a Juan a las 20")).rejects.toBeDefined();
    expect(services).not.toHaveBeenCalled();
    expect(day).not.toHaveBeenCalled();
  });

  // The model fills a missing field with an empty string, an extra key or an impossible
  // value: the professional gets a question, and no tenant data is read.
  it.each([
    ["extra arguments", proposalArgs.replace("}", ',"accountId":"account-b"}')],
    ["bad time", proposalArgs.replace("20:00", "24:00")],
    ["empty time", proposalArgs.replace("20:00", "")],
    ["empty client name", proposalArgs.replace("Juan", "")],
    ["invalid calendar date", proposalArgs.replace("2026-11-02", "2026-02-30")],
  ] as const)("asks instead of failing on %s", async (_, args) => {
    const day = vi.fn();
    const services = vi.fn();
    const ask = createAgendaCopilot({
      select: () =>
        Promise.resolve({ calls: [{ ...proposalCall, arguments: args }] }),
      day,
      services,
    });

    await expect(ask(scope, "Agendame a Juan a las 20")).resolves.toEqual({
      kind: "clarify",
      question: expect.stringContaining("a qué hora") as unknown,
    });
    expect(services).not.toHaveBeenCalled();
    expect(day).not.toHaveBeenCalled();
  });

  // The model fills a missing name with another word of the request, or invents one.
  it.each([
    ["Agendame mañana a las 20", "mañana"],
    ["Agendame mañana a las 20", "Mañana a las 20"],
    ["Agendame pasado mañana a las 20", "pasado mañana"],
    ["Agendame el martes a las 20", "martes"],
    ["Agendame un turno mañana a las 20", "turno"],
    ["Agendame un cliente mañana a las 20", "Cliente"],
    ["Agendame mañana a las 20", "Ana"],
    ["Agendame mañana a las 20", "Juan"],
  ])("asks who it is for: %s -> %s", async (prompt, clientName) => {
    const services = vi.fn();
    const ask = createAgendaCopilot({
      select: () =>
        Promise.resolve({
          calls: [
            {
              ...proposalCall,
              arguments: proposalArgs.replace("  Juan  ", clientName),
            },
          ],
        }),
      day: vi.fn(),
      services,
    });

    await expect(ask(scope, prompt)).resolves.toEqual({
      kind: "clarify",
      question: expect.stringContaining("Para quién") as unknown,
    });
    expect(services).not.toHaveBeenCalled();
  });

  it.each([
    ["agendame a juan perez mañana a las 20", "Juan Pérez"],
    ["Agendame a Domingo mañana a las 20", "Domingo"],
    ["Agendame a Juan de la tarde mañana a las 20", "Juan de la tarde"],
  ])("keeps a name the professional wrote: %s", async (prompt, clientName) => {
    const ask = createAgendaCopilot({
      select: () =>
        Promise.resolve({
          calls: [
            {
              ...proposalCall,
              arguments: proposalArgs.replace("  Juan  ", clientName),
            },
          ],
        }),
      day: vi.fn(),
      services: () =>
        Promise.resolve([
          { id: "svc", name: "Corte", durationMin: 30, price: 1, uses: 1 },
        ]),
    });

    await expect(ask(scope, prompt)).resolves.toMatchObject({
      kind: "proposal",
      proposal: { clientName },
    });
  });
});
