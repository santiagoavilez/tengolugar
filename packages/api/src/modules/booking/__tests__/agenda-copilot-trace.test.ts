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

  it("masks every argument except dates and times, even a field the tools do not define", () => {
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
    expect(args.note).toMatch(/^Cliente_[0-9a-f]{6} Cliente_[0-9a-f]{6}$/);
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
});
