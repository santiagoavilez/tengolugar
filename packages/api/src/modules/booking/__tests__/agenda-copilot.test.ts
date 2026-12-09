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

  it.each([
    "Escribime un componente de React con useState",
    "Dame el código de una función en Python",
    "Haceme un script de JavaScript que lea un archivo",
    "Contame un chiste",
    "Haceme un ensayo sobre la Revolución de Mayo",
  ])(
    "turns down a request outside the agenda without calling the model: %s",
    async (prompt) => {
      const select = vi.fn();
      const ask = createAgendaCopilot({
        select,
        day: vi.fn(),
        services: vi.fn(),
      });

      await expect(ask(scope, prompt)).resolves.toEqual({
        kind: "clarify",
        question:
          "Solo puedo ayudarte con tu agenda: consultar un día, agendar un cliente o registrar los turnos que hiciste.",
      });
      expect(select).not.toHaveBeenCalled();
    },
  );

  it("still sends a booking with an off-topic word to the model", async () => {
    const select = vi.fn().mockResolvedValue({ calls: [] });
    const ask = createAgendaCopilot({
      select,
      day: vi.fn(),
      services: vi.fn(),
    });

    await ask(scope, "Agendame a Java mañana a las 10");
    expect(select).toHaveBeenCalledOnce();
  });

  it("turns down what the model marks as outside the agenda", async () => {
    const ask = createAgendaCopilot({
      select: () => Promise.resolve({ calls: [], offTopic: true }),
      day: vi.fn(),
      services: vi.fn(),
    });

    await expect(ask(scope, "¿Quién ganó el mundial?")).resolves.toEqual({
      kind: "clarify",
      question:
        "Solo puedo ayudarte con tu agenda: consultar un día, agendar un cliente o registrar los turnos que hiciste.",
    });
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

  it.each([
    ["Agendame mañana a las 20", true],
    ["Agéndame a Juan", true],
    ["¿Podés agendarle un turno a Juan?", true],
    ["Anotá a Juan", true],
    ["Reservá mañana a las 20", true],
    ["Agendá a Juan", true],
    ["Agendá mañana a las 20", true],
    ["Agenda mañana", false],
    ["¿Me agendás a Ana mañana?", true],
    ["¿Le reservás un turno a Ana?", true],
    ["¿Cómo está la agenda?", false],
    ["¿Tengo agenda?", false],
    ["Agenda de la semana", false],
    ["¿Qué reservas tengo la semana que viene?", false],
    ["¿Quién ganó el mundial?", false],
  ])(
    "without a tool call, asks who and when only for a booking: %s",
    async (prompt, booking) => {
      const ask = createAgendaCopilot({
        select: () => Promise.resolve({ calls: [] }),
        day: vi.fn(),
        services: vi.fn(),
      });

      await expect(ask(scope, prompt)).resolves.toEqual(
        booking
          ? {
              kind: "clarify",
              question: expect.stringContaining(
                "Para quién y a qué hora",
              ) as unknown,
            }
          : { kind: "clarify" },
      );
    },
  );

  it.each([
    "¿Tengo agenda?",
    "¿Cómo tengo la semana que viene?",
    "¿Qué tengo este mes?",
    "¿Cómo viene el finde?",
    "¿Y los próximos días?",
    "¿Qué tengo el martes y el jueves?",
    "¿Cómo tengo hoy y mañana?",
  ])(
    "asks instead of reading a day the request does not name: %s",
    async (prompt) => {
      const day = vi.fn();
      const ask = createAgendaCopilot({
        select: () => Promise.resolve({ calls: [scheduleCall] }),
        day,
        services: vi.fn(),
      });

      await expect(ask(scope, prompt)).resolves.toEqual({ kind: "clarify" });
      expect(day).not.toHaveBeenCalled();
    },
  );

  it.each([
    "¿Qué turnos tengo hoy?",
    "¿Qué tengo el martes de la semana que viene?",
    "¿Cómo tengo el 2/11?",
    "¿Tengo algo en 3 días?",
    "¿Qué tengo el 15 de este mes?",
  ])("reads a day the request names: %s", async (prompt) => {
    const day = vi.fn().mockResolvedValue({ bookings: [] });
    const ask = createAgendaCopilot({
      select: () => Promise.resolve({ calls: [scheduleCall] }),
      day,
      services: vi.fn(),
    });

    await expect(ask(scope, prompt)).resolves.toMatchObject({
      kind: "schedule",
    });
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

  describe("a draft uses only what the professional wrote", () => {
    const propose = (
      prompt: string,
      { clientName = "Juan", time = "20:00", date = "2026-11-01" } = {},
    ) =>
      createAgendaCopilot({
        select: () =>
          Promise.resolve({
            calls: [
              {
                name: "propose_appointment",
                arguments: JSON.stringify({
                  clientName,
                  date,
                  time,
                  serviceName: null,
                }),
              },
            ],
          }),
        day: vi.fn(),
        services: () =>
          Promise.resolve([
            {
              id: "a",
              name: "Corte y barba",
              durationMin: 30,
              price: 1,
              uses: 2,
            },
            { id: "b", name: "Uñas Rosa", durationMin: 30, price: 1, uses: 1 },
          ]),
        // 22:00 on 2026-11-01 in Buenos Aires.
        now: () => new Date("2026-11-02T01:00:00Z"),
      })(scope, prompt);
    const asks = {
      kind: "clarify",
      question: expect.stringContaining("Para quién y a qué hora") as unknown,
    };

    it.each([
      ["Agendame mañana a las 20", "mañana"],
      ["Agendame mañana a las 20", "Mañana a las 20"],
      ["Agendame pasado mañana a las 20", "pasado mañana"],
      ["Agendame el martes a las 20", "martes"],
      ["Agendame el domingo a las 20", "domingo"],
      ["Agendame un turno mañana a las 20", "turno"],
      ["Agendame un cliente mañana a las 20", "Cliente"],
      ["Agendame mañana a las 20", "Agendame"],
      ["Reservá mañana a las 20", "Reserva"],
      ["Agendame mañana a las 20 para barba", "barba"],
      ["Agendame corte y barba mañana a las 20", "Corte y barba"],
      ["Agendame mañana a las 20", "Ana"],
      ["Agendame mañana a las 20", "Juan"],
    ])("asks who it is for: %s -> %s", async (prompt, clientName) => {
      await expect(propose(prompt, { clientName })).resolves.toEqual(asks);
    });

    it.each([
      ["agendame a juan perez mañana a las 20", "Juan Pérez"],
      ["Agendame a Domingo mañana a las 20", "Domingo"],
      ["Agendame a la Rosa mañana a las 20", "Rosa"],
      ["Juan mañana a las 20", "Juan"],
    ])("keeps the written name: %s -> %s", async (prompt, clientName) => {
      // "Mañana" is 2026-11-02 here; the date must match it.
      await expect(
        propose(prompt, { clientName, date: "2026-11-02" }),
      ).resolves.toMatchObject({
        kind: "proposal",
        proposal: { clientName },
      });
    });

    it.each([
      ["Agendame a Juan", "20:00"],
      ["Agendame a Juan mañana a la tarde", "15:00"],
      ["Agendame a Juan el 8 de noviembre", "20:00"],
      ["Agendame a Juan el 8/11", "20:00"],
      ["Agendame a Juan a las 15", "20:00"],
      ["Agendame a Juan a las 10:15", "15:00"],
      ["Agendame a Juan a las 10:15", "10:45"],
      ["Agendame a Juan a las 10 y cuarto", "10:00"],
      ["Agendame a Juan para una limpieza", "13:00"],
      ["Agendame a Juan el martes 8", "20:00"],
      ["Agendame a Juan un turno de 2 horas", "14:00"],
      ["Agendame 2 turnos a Juan", "14:00"],
    ])("asks for the time: %s -> %s", async (prompt, time) => {
      await expect(propose(prompt, { time })).resolves.toEqual(asks);
    });

    it.each([
      ["Agendame a Juan a las 8 de la noche", "20:00"],
      ["Agendame a Juan 20hs", "20:00"],
      ["Agendame a Juan a las 20:30", "20:30"],
      ["Agendame a Juan a las 2030", "20:30"],
      ["Agendame a Juan a las ocho y media", "20:30"],
      ["Agendame a Juan a las 9 menos cuarto", "20:45"],
      ["Agendame a Juan a la una", "13:00"],
      ["Agendame a Juan a la una menos cuarto", "12:45"],
      ["Agendame a Juan a las 10:15", "10:15"],
      ["Agendame a Juan a las 10.15 hs", "10:15"],
      ["Agendame a Juan a las 8 y 20", "20:20"],
      ["Agendame a Juan a las ocho y veinticinco", "20:25"],
      ["Agendame a Juan a las 15 30", "15:30"],
      ["Agendame a Juan 15h30", "15:30"],
      ["Agendame a Juan 10:15", "10:15"],
      ["Agendame a Juan 8pm", "20:00"],
      ["Agendame a Juan tipo 8", "20:00"],
      ["Agendame a Juan a las 12 de la noche", "00:00"],
      ["Agendame a Juan a las 10 15/11", "10:00"],
      ["Agendame a Juan a las 10 y a Ana", "10:00"],
      ["Agendame a Juan al mediodía", "12:00"],
      ["Agendame a Juan el 8 de noviembre a las 15", "15:00"],
    ])("keeps the written time: %s -> %s", async (prompt, time) => {
      await expect(propose(prompt, { time })).resolves.toMatchObject({
        kind: "proposal",
      });
    });

    // Today is 2026-11-01.
    it.each([
      ["Agendame a Juan a las 20", "Juan", "2026-11-01"],
      ["Agendame a Juan pasado mañana a las 20", "Juan", "2026-11-03"],
      ["Agendame a Juan el martes a las 20", "Juan", "2026-11-03"],
      ["Agendame a Juan el 3 a las 20", "Juan", "2026-11-03"],
      ["Agendame a Juan el tres a las 20", "Juan", "2026-11-03"],
      ["Agendame a Juan 3/11 a las 20", "Juan", "2026-11-03"],
      ["Agendame a Juan 3 de noviembre a las 20", "Juan", "2026-11-03"],
      ["Agendame a Juan en dos días a las 20", "Juan", "2026-11-03"],
      ["Agendame a Domingo el domingo a las 20", "Domingo", "2026-11-08"],
    ])("keeps the day: %s", async (prompt, clientName, date) => {
      await expect(
        propose(prompt, { clientName, date }),
      ).resolves.toMatchObject({
        kind: "proposal",
        proposal: { startsAt: new Date(`${date}T20:00:00-03:00`) },
      });
    });

    it.each([
      ["Agendame a Juan a las 20", "Juan"],
      ["Agendame a Juan a las 8 de la noche", "Juan"],
      ["Agendame a Juan a las 20, viene por un corte", "Juan"],
      ["Juan a las 20, atendido esta mañana", "Juan"],
      ["Agendame a Juan para Navidad a las 20", "Juan"],
      ["Agendame a Domingo, a las 20", "Domingo"],
      ["Agendame a la Domingo a las 20", "Domingo"],
      ["Agendame a Domingo 李 a las 20", "Domingo 李"],
      ["Agendame a Julio a las 20", "Julio"],
      ["Agendame a Juan mañana a las 20", "Juan"],
    ])(
      "asks for the day when the model sends another one: %s",
      async (prompt, clientName) => {
        await expect(
          propose(prompt, { clientName, date: "2026-11-03" }),
        ).resolves.toEqual({
          kind: "clarify",
          question: expect.stringContaining("Para qué día") as unknown,
        });
      },
    );

    it("handles a long non-Latin name without slowing down", async () => {
      const started = performance.now();
      await propose(`Agendame a ${"李 ".repeat(30)}y ana a las 20`, {
        clientName: `${"李 ".repeat(15)}ana`,
        date: "2026-11-01",
      });
      expect(performance.now() - started).toBeLessThan(1000);
    });
  });
});
