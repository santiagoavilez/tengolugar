import { describe, expect, it } from "vitest";

import { draftSamples } from "../agenda-copilot-trace-export";

const trace = {
  id: "1a2b3c4d-1111-4111-8111-111111111111",
  prompt: 'Agendame a Cliente_abc123 "mañana" a las 15',
  calls: [
    {
      name: "propose_appointment",
      arguments: '{"clientName":"Cliente_abc123","date":"2026-03-06"}',
    },
  ],
  promptVersion: "0123456789ab",
  createdAt: new Date("2026-03-05T13:00:00Z"),
  outcome: "failed" as const,
  resolution: null,
};

describe("draftSamples", () => {
  it("writes one draft Sample per trace, with its context as comments", () => {
    expect(draftSamples([trace])).toBe(
      [
        "// Draft samples for agenda-copilot.live.test.ts: rename each Cliente_xxxxxx,",
        "// move the date to the eval's today (2026-11-01) and write the check before adding.",
        "  // Trace 1a2b3c4d, 2026-03-05, outcome failed, resolution none, prompt version 0123456789ab.",
        '  // propose_appointment {"clientName":"Cliente_abc123","date":"2026-03-06"}',
        "  {",
        '    id: "trace-1a2b3c4d",',
        '    prompt: "Agendame a Cliente_abc123 \\"mañana\\" a las 15",',
        "    check: () => false,",
        "  },",
        "",
      ].join("\n"),
    );
  });

  it("says so for a call with no tool and for unreadable arguments", () => {
    const text = draftSamples([
      { ...trace, calls: [], outcome: "clarify" },
      {
        ...trace,
        calls: [{ name: "propose_day_log", arguments: null }],
        outcome: "day_log",
        resolution: "cancelled",
      },
    ]);

    expect(text).toContain("  // No tool call.\n");
    expect(text).toContain("  // propose_day_log (unreadable arguments)\n");
    expect(text).toContain("outcome day_log, resolution cancelled");
  });

  it("explains that there is nothing to export", () => {
    expect(draftSamples([])).toBe(
      "// No failed or discarded copilot traces in the last 30 days.\n",
    );
  });
});
