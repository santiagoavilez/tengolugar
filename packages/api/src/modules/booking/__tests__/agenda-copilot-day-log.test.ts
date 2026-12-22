import { describe, expect, it, vi } from "vitest";

import { createAgendaCopilot } from "../agenda-copilot";

const scope = {
  accountId: "account-a",
  professionalId: "professional-a",
  timezone: "America/Argentina/Buenos_Aires",
};
// 2026-11-02 21:00 in Buenos Aires.
const now = () => new Date("2026-11-03T00:00:00Z");
const services = [
  { id: "cut", name: "Corte", durationMin: 30, price: 8000, uses: 9 },
  { id: "beard", name: "Barba", durationMin: 20, price: 5000, uses: 2 },
];
const ASK_ENTRIES =
  "¿Qué turnos hiciste? Escribí el cliente y la hora de cada uno. Por ejemplo: «Hoy hice a Juan a las 10 y a Pedro a las 11».";

const logCall = (args: object) => ({
  name: "propose_day_log",
  arguments: JSON.stringify(args),
});
const askWith = (args: object, listServices = vi.fn()) =>
  createAgendaCopilot({
    select: () => Promise.resolve({ calls: [logCall(args)] }),
    day: vi.fn(),
    services: listServices,
    now,
  });

describe("agenda copilot day log", () => {
  it("builds an editable table with only the caller's services", async () => {
    const listServices = vi.fn().mockResolvedValue(services);
    const ask = askWith(
      {
        date: "2026-11-02",
        entries: [
          { clientName: " Juan ", time: "10:00", serviceName: null },
          { clientName: "Pedro", time: "11:30", serviceName: "barba" },
        ],
      },
      listServices,
    );

    await expect(
      ask(scope, "Hoy hice 2 turnos: Juan a las 10, Pedro a las 11:30 barba"),
    ).resolves.toEqual({
      kind: "day_log",
      date: "2026-11-02",
      timezone: scope.timezone,
      services: [
        { id: "cut", name: "Corte", durationMin: 30, price: 8000 },
        { id: "beard", name: "Barba", durationMin: 20, price: 5000 },
      ],
      rows: [
        { clientName: "Juan", time: "10:00", serviceId: "cut" },
        { clientName: "Pedro", time: "11:30", serviceId: "beard" },
      ],
    });
    expect(listServices).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "professional-a",
    );
  });

  it("keeps two clients with the same name as two rows", async () => {
    const ask = askWith(
      {
        date: "2026-11-02",
        entries: [
          { clientName: "Juan", time: "10:00", serviceName: null },
          { clientName: "Juan", time: "15:00", serviceName: null },
        ],
      },
      vi.fn().mockResolvedValue(services),
    );

    const result = await ask(
      scope,
      "Hoy hice a Juan a las 10 y a Juan a las 15",
    );
    expect(result).toMatchObject({
      rows: [
        { clientName: "Juan", time: "10:00" },
        { clientName: "Juan", time: "15:00" },
      ],
    });
  });

  it("leaves the service for the professional when it cannot be resolved", async () => {
    const tied = services.map((service) => ({ ...service, uses: 1 }));
    const ask = askWith(
      {
        date: "2026-11-02",
        entries: [{ clientName: "Juan", time: "10:00", serviceName: null }],
      },
      vi.fn().mockResolvedValue(tied),
    );

    await expect(ask(scope, "Hoy hice a Juan a las 10")).resolves.toMatchObject(
      {
        rows: [{ clientName: "Juan", time: "10:00", serviceId: null }],
      },
    );
  });

  it("asks for a service first when the professional has none", async () => {
    const ask = askWith(
      {
        date: "2026-11-02",
        entries: [{ clientName: "Juan", time: "10:00", serviceName: null }],
      },
      vi.fn().mockResolvedValue([]),
    );

    await expect(ask(scope, "Hoy hice a Juan a las 10")).resolves.toEqual({
      kind: "clarify",
      question: "Primero creá un servicio para poder agendar.",
    });
  });

  it.each([
    [
      "a name not written",
      [{ clientName: "Pedro", time: "10:00", serviceName: null }],
    ],
    [
      "a time not written",
      [{ clientName: "Juan", time: "12:00", serviceName: null }],
    ],
    [
      "a filler word as the name",
      [{ clientName: "turnos", time: "10:00", serviceName: null }],
    ],
    ["no entries", []],
    ["an empty name", [{ clientName: "", time: "10:00", serviceName: null }]],
  ])("asks again for %s", async (_, entries) => {
    const ask = askWith(
      { date: "2026-11-02", entries },
      vi.fn().mockResolvedValue(services),
    );

    await expect(
      ask(scope, "Hoy hice 2 turnos: Juan a las 10"),
    ).resolves.toEqual({ kind: "clarify", question: ASK_ENTRIES });
  });

  it("asks which day when the model picks a day the request does not name", async () => {
    const ask = askWith(
      {
        date: "2026-11-01",
        entries: [{ clientName: "Juan", time: "10:00", serviceName: null }],
      },
      vi.fn().mockResolvedValue(services),
    );

    await expect(ask(scope, "Hice a Juan a las 10")).resolves.toMatchObject({
      kind: "clarify",
      question: expect.stringContaining("¿Para qué día?") as string,
    });
  });

  it("accepts another day the request names", async () => {
    const ask = askWith(
      {
        date: "2026-11-01",
        entries: [{ clientName: "Juan", time: "10:00", serviceName: null }],
      },
      vi.fn().mockResolvedValue(services),
    );

    await expect(
      ask(scope, "Ayer hice a Juan a las 10"),
    ).resolves.toMatchObject({ kind: "day_log", date: "2026-11-01" });
  });

  it.each([
    ["an extra field", { accountId: "account-b" }],
    ["more than 20 entries", { many: true }],
  ])("rejects %s in the arguments", async (_, extra) => {
    const entries = Array.from({ length: "many" in extra ? 21 : 1 }, () => ({
      clientName: "Juan",
      time: "10:00",
      serviceName: null,
    }));
    const args =
      "many" in extra
        ? { date: "2026-11-02", entries }
        : { date: "2026-11-02", entries, ...extra };
    const listServices = vi.fn();

    await expect(
      askWith(args, listServices)(scope, "Hoy hice a Juan a las 10"),
    ).resolves.toEqual({ kind: "clarify", question: ASK_ENTRIES });
    expect(listServices).not.toHaveBeenCalled();
  });
});

describe("agenda copilot day log without a tool call", () => {
  it.each([
    "Hoy hice a Juan a las 10 y a Pedro",
    "Ayer atendí a Luis",
    "Hoy hice 5 turnos",
    "Registrá los turnos de hoy",
  ])("asks for the visits: %s", async (prompt) => {
    const ask = createAgendaCopilot({
      select: () => Promise.resolve({ calls: [] }),
      day: vi.fn(),
      services: vi.fn(),
    });

    await expect(ask(scope, prompt)).resolves.toEqual({
      kind: "clarify",
      question: ASK_ENTRIES,
    });
  });
});

describe("agenda copilot day log times", () => {
  it("asks when two rows share a time, since one of them was not written for that client", async () => {
    const ask = askWith(
      {
        date: "2026-11-02",
        entries: [
          { clientName: "Juan", time: "10:00", serviceName: null },
          { clientName: "Pedro", time: "10:00", serviceName: null },
        ],
      },
      vi.fn().mockResolvedValue(services),
    );

    await expect(
      ask(scope, "Hoy hice a Juan a las 10 y a Pedro"),
    ).resolves.toEqual({ kind: "clarify", question: ASK_ENTRIES });
  });

  it.each([
    "Hoy hice a Juan a las 10 y a Pedro",
    "Hoy hice a Juan a las 10, Pedro y Ana",
  ])(
    "asks when a written client is left out of the table: %s",
    async (prompt) => {
      const ask = askWith(
        {
          date: "2026-11-02",
          entries: [{ clientName: "Juan", time: "10:00", serviceName: null }],
        },
        vi.fn().mockResolvedValue(services),
      );

      await expect(ask(scope, prompt)).resolves.toEqual({
        kind: "clarify",
        question: ASK_ENTRIES,
      });
    },
  );

  it.each([
    "Hoy hice 2 turnos: Juan a las 10 con barba y Pedro a las 11 hs",
    "Hoy atendí a Juan a las diez y a Pedro a las 11 de la mañana",
    "El lunes 2 de noviembre hice a Juan a las 10 am y después a Pedro a las 11",
  ])(
    "keeps the table when every written word is accounted for: %s",
    async (prompt) => {
      const ask = askWith(
        {
          date: "2026-11-02",
          entries: [
            { clientName: "Juan", time: "10:00", serviceName: null },
            { clientName: "Pedro", time: "11:00", serviceName: null },
          ],
        },
        vi.fn().mockResolvedValue(services),
      );

      await expect(ask(scope, prompt)).resolves.toMatchObject({
        kind: "day_log",
      });
    },
  );
});

describe("agenda copilot day log adversarial cases", () => {
  const ASK_DAY = expect.stringContaining("¿Para qué día?") as string;
  const row = (clientName: string, time: string, serviceName = null) => ({
    clientName,
    time,
    serviceName,
  });
  const log = (prompt: string, date: string, entries: object[]) =>
    askWith({ date, entries }, vi.fn().mockResolvedValue(services))(
      scope,
      prompt,
    );

  it("asks when the model swaps two clients' times", async () => {
    await expect(
      log("Hoy hice a Juan a las 10 y a Pedro a las 11", "2026-11-02", [
        row("Juan", "11:00"),
        row("Pedro", "10:00"),
      ]),
    ).resolves.toEqual({ kind: "clarify", question: ASK_ENTRIES });
  });

  it("keeps two clients really seen at the same time", async () => {
    await expect(
      log("Hoy hice a Juan a las 10 y a Pedro a las 10", "2026-11-02", [
        row("Juan", "10:00"),
        row("Pedro", "10:00"),
      ]),
    ).resolves.toMatchObject({ kind: "day_log" });
  });

  it.each([
    ["Ayer hice a Juan a las 10", "2026-10-31"],
    ["Ayer hice a Juan a las 10", "2026-11-02"],
    ["Anteayer hice a Juan a las 10", "2026-11-01"],
    ["Ayer y hoy hice a Juan a las 10", "2026-11-01"],
  ])(
    "asks for the day when the date is not the one written: %s on %s",
    async (prompt, date) => {
      await expect(log(prompt, date, [row("Juan", "10:00")])).resolves.toEqual({
        kind: "clarify",
        question: ASK_DAY,
      });
    },
  );

  it.each([
    ["Ayer hice a Juan a las 10", "2026-11-01"],
    ["Anteayer hice a Juan a las 10", "2026-10-31"],
    ["Hoy hice a Juan a las 10 de la mañana", "2026-11-02"],
  ])("keeps the written day: %s on %s", async (prompt, date) => {
    await expect(
      log(prompt, date, [row("Juan", "10:00")]),
    ).resolves.toMatchObject({ kind: "day_log", date });
  });

  it("asks when the model drops a client the request names", async () => {
    await expect(
      log("Hoy hice a Juan a las 10 y a Pedro a las 11", "2026-11-02", [
        row("Juan", "10:00"),
      ]),
    ).resolves.toEqual({ kind: "clarify", question: ASK_ENTRIES });
  });

  // From production traces (2026-12-16): a plural service word was left over and asked.
  it.each([
    [
      "the model's service",
      "Hoy hice 2 cortes más a Juan a las 10 y a Pedro a las 17",
      "corte",
    ],
    [
      "the catalog's service",
      "Hoy hice 2 cortes con Juan a las 8 y otro con Pedro a las 9 am",
      null,
    ],
  ])(
    "reads a plural service word as %s, not a dropped client",
    async (_, prompt, serviceName) => {
      await expect(
        log(prompt, "2026-11-02", [
          {
            clientName: "Juan",
            time: prompt.includes("a las 8") ? "08:00" : "10:00",
            serviceName,
          },
          {
            clientName: "Pedro",
            time: prompt.includes("a las 9") ? "09:00" : "17:00",
            serviceName,
          },
        ]),
      ).resolves.toMatchObject({
        kind: "day_log",
        rows: [
          { clientName: "Juan", serviceId: "cut" },
          { clientName: "Pedro", serviceId: "cut" },
        ],
      });
    },
  );

  it("still asks for a plural word that is not a service", async () => {
    await expect(
      log(
        "Hoy hice 2 Martinez a Juan a las 10 y a Pedro a las 11",
        "2026-11-02",
        [row("Juan", "10:00"), row("Pedro", "11:00")],
      ),
    ).resolves.toEqual({ kind: "clarify", question: ASK_ENTRIES });
  });

  it("leaves an unknown service to the picker instead of asking", async () => {
    await expect(
      log("Ayer hice masaje a Juan a las 10", "2026-11-01", [
        { clientName: "Juan", time: "10:00", serviceName: "masaje" },
      ]),
    ).resolves.toMatchObject({
      kind: "day_log",
      rows: [{ clientName: "Juan", time: "10:00", serviceId: null }],
    });
  });
});
