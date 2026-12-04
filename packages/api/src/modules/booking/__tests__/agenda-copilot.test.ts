import { describe, expect, it, vi } from "vitest";

import { createAgendaCopilot } from "../agenda-copilot";

const scope = {
  accountId: "account-a",
  professionalId: "professional-a",
  timezone: "America/Argentina/Buenos_Aires",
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
    });

    await expect(ask(scope, "agenda mañana")).rejects.toBeDefined();
    expect(day).not.toHaveBeenCalled();
  });

  it("clarifies requests without a selected date and does not read bookings", async () => {
    const day = vi.fn();
    const ask = createAgendaCopilot({
      select: () => Promise.resolve({ calls: [] }),
      day,
    });

    await expect(ask(scope, "¿Tengo agenda?")).resolves.toEqual({
      kind: "clarify",
    });
    expect(day).not.toHaveBeenCalled();
  });

  it("reads only the server-selected professional and projects the day", async () => {
    const select = vi.fn().mockResolvedValue({
      calls: [{ name: "get_schedule", arguments: '{"date":"2026-11-02"}' }],
    });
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
    expect(select).toHaveBeenCalledExactlyOnceWith(
      "¿Cómo tengo la agenda mañana?",
      "2026-11-01",
    );
  });
});
