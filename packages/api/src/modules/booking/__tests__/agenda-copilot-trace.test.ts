import { describe, expect, it } from "vitest";

import { maskTrace } from "../agenda-copilot-trace";

const base = {
  secret: "test-secret",
  usageId: "11111111-1111-4111-8111-111111111111",
  serviceNames: ["Corte clásico"],
};

describe("maskTrace", () => {
  it("replaces an unknown word with a pseudonym and keeps agenda words", () => {
    const { prompt } = maskTrace({
      ...base,
      prompt: "Agendame a Juan mañana a las 15",
      calls: [],
    });

    expect(prompt).toMatch(/^Agendame a Cliente_[0-9a-f]{6} mañana a las 15$/);
  });

  it("uses the same pseudonym in the prompt and the tool call arguments", () => {
    const { prompt, calls } = maskTrace({
      ...base,
      prompt: "Agendame a juan mañana a las 15 corte clásico",
      calls: [
        {
          name: "propose_appointment",
          arguments: JSON.stringify({
            clientName: "Juán",
            date: "2026-12-12",
            time: "15:00",
            serviceName: "Corte clásico",
          }),
        },
      ],
    });

    const pseudonym = /Cliente_[0-9a-f]{6}/.exec(prompt)?.[0];
    expect(pseudonym).toBeDefined();
    expect(JSON.parse(calls[0]?.arguments ?? "")).toEqual({
      clientName: pseudonym,
      date: "2026-12-12",
      time: "15:00",
      serviceName: "Corte clásico",
    });
  });

  it("masks every client of a day log, keeping times", () => {
    const { calls } = maskTrace({
      ...base,
      prompt: "Hoy hice Juan Pérez a las 10 y Ana a las 11",
      calls: [
        {
          name: "propose_day_log",
          arguments: JSON.stringify({
            date: "2026-12-11",
            entries: [
              { clientName: "Juan Pérez", time: "10:00", serviceName: null },
              { clientName: "Ana", time: "11:00", serviceName: null },
            ],
          }),
        },
      ],
    });

    const args = JSON.parse(calls[0]?.arguments ?? "") as {
      entries: { clientName: string; time: string }[];
    };
    expect(args.entries.map((entry) => entry.time)).toEqual(["10:00", "11:00"]);
    for (const { clientName } of args.entries)
      expect(clientName).toMatch(/^(Cliente_[0-9a-f]{6} ?)+$/);
  });

  it("is stable within a trace and differs across traces", () => {
    const input = { ...base, prompt: "Agendame a Juan", calls: [] };
    const first = maskTrace(input).prompt;

    expect(maskTrace(input).prompt).toBe(first);
    expect(
      maskTrace({
        ...input,
        usageId: "22222222-2222-4222-8222-222222222222",
      }).prompt,
    ).not.toBe(first);
  });

  it("replaces phones and emails before masking words", () => {
    const { prompt } = maskTrace({
      ...base,
      prompt:
        "Agendame a las 15, tel 11 5555-1234 o +54 9 11 4444 3333, mail ana@x.com",
      calls: [],
    });

    expect(prompt).not.toMatch(/5555|4444|ana|x\.com/);
    expect(prompt).toContain("[telefono]");
    expect(prompt).toContain("[email]");
    expect(prompt).toContain("a las 15");
  });

  it("replaces phones written with dots or parentheses", () => {
    const { prompt } = maskTrace({
      ...base,
      prompt: "Agendame a las 15, tel (11) 5555.1234",
      calls: [],
    });

    expect(prompt).not.toMatch(/5555|1234/);
    expect(prompt).toContain("a las 15");
  });

  it("masks every argument except dates and times, even a field the tools do not define and its name", () => {
    const { calls } = maskTrace({
      ...base,
      prompt: "Agendame a Juan",
      calls: [
        {
          name: "propose_appointment",
          arguments: JSON.stringify({
            clientName: "Juan",
            note: "Juan Pérez",
            date: "2026-12-12",
            time: "15:00",
          }),
        },
      ],
    });

    const args = JSON.parse(calls[0]?.arguments ?? "") as Record<
      string,
      string
    >;
    expect(args).not.toHaveProperty("note");
    expect(Object.values(args)).toContainEqual(
      expect.stringMatching(/^Cliente_[0-9a-f]{6} Cliente_[0-9a-f]{6}$/),
    );
    expect(args).toMatchObject({ date: "2026-12-12", time: "15:00" });
  });

  it("keeps malformed tool arguments out of the trace", () => {
    const { calls } = maskTrace({
      ...base,
      prompt: "Agendame a Juan",
      calls: [{ name: "propose_appointment", arguments: "{Juan" }],
    });

    expect(calls).toEqual([{ name: "propose_appointment", arguments: null }]);
  });

  it("replaces phones written with Unicode dashes", () => {
    const { prompt } = maskTrace({
      ...base,
      prompt: "Agendame a las 15, tel 11–5555–1234 o 11—5555—4321",
      calls: [],
    });

    expect(prompt).not.toMatch(/5555|1234|4321/);
    expect(prompt).toContain("a las 15");
  });

  it("masks a date or time argument that is not a date or a time", () => {
    const { calls } = maskTrace({
      ...base,
      prompt: "Agendame a Juan",
      calls: [
        {
          name: "propose_appointment",
          arguments: JSON.stringify({
            clientName: "Juan",
            date: "ana@x.com",
            time: "Juan 1155551234",
            serviceName: 1155551234,
          }),
        },
      ],
    });

    const args = calls[0]?.arguments ?? "";
    expect(args).not.toMatch(/ana|x\.com|Juan|5555/);
    expect(JSON.parse(args)).toMatchObject({
      date: "[email]",
      time: expect.stringMatching(/^Cliente_[0-9a-f]{6} \[telefono\]$/),
      serviceName: null,
    });
  });

  it("always pseudonymizes a client name, even an agenda word, in the arguments and the prompt", () => {
    const { prompt, calls } = maskTrace({
      ...base,
      prompt: "Agendame a Domingo el domingo a las 15",
      calls: [
        {
          name: "propose_appointment",
          arguments: JSON.stringify({
            clientName: "Domingo",
            date: "2026-12-13",
            time: "15:00",
            serviceName: "Corte clásico",
          }),
        },
      ],
    });

    const { clientName } = JSON.parse(calls[0]?.arguments ?? "") as {
      clientName: string;
    };
    expect(clientName).toMatch(/^Cliente_[0-9a-f]{6}$/);
    expect(prompt).toBe(`Agendame a ${clientName} el ${clientName} a las 15`);
  });

  it("masks argument keys and tool names the tools do not define", () => {
    const { calls } = maskTrace({
      ...base,
      prompt: "Agendame a Juan",
      calls: [
        {
          name: "ana@x.com",
          arguments: JSON.stringify({ "Juan Pérez": "15:00" }),
        },
      ],
    });

    expect(JSON.stringify(calls)).not.toMatch(/ana|Juan|Pérez/);
    expect(calls[0]?.name).toBe("[desconocida]");
  });
});
