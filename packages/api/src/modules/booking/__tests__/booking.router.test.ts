import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createBookingRouter } from "../booking.router";

const mockService = vi.hoisted(() => ({
  day: vi.fn(),
  createBlock: vi.fn(),
  createAppointment: vi.fn(),
  cancel: vi.fn(),
  markAttendance: vi.fn(),
  attendanceStats: vi.fn(),
  incomeSummary: vi.fn(),
  reminderList: vi.fn(),
  markReminderSent: vi.fn(),
  clients: vi.fn(),
}));
const mockAccountRepo = vi.hoisted(() => ({
  findContextByClerkUserId: vi.fn(),
}));

const uuid = "123e4567-e89b-42d3-a456-426614174000";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: vi.fn(() => mockAccountRepo),
}));
vi.mock("../booking.repository", () => ({
  createBookingRepository: vi.fn(() => ({})),
}));
vi.mock("../booking.service", () => ({
  createBookingService: vi.fn(() => mockService),
}));

const as = callerAs("booking", createBookingRouter());

describe("booking router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
  });

  it("delegates with the ids from context, never from input", async () => {
    const caller = as("user_1");
    const startsAt = new Date("2026-11-09T13:00:00Z");
    const endsAt = new Date("2026-11-09T14:00:00Z");

    await caller.day({ date: "2026-11-09" });
    await caller.createBlock({
      startsAt,
      endsAt,
      note: "Banco",
      accountId: "evil",
      professionalId: "evil",
    });
    await caller.createAppointment({
      serviceId: uuid,
      startsAt,
      clientName: "Juan",
      professionalId: "evil",
    });
    await caller.cancel({ id: uuid, reason: " Cambio\n de horario " });
    await caller.markAttendance({
      id: uuid,
      status: "no_show",
      professionalId: "evil",
    });
    await caller.attendanceStats({ from: "2026-11-01", to: "2026-12-01" });
    await caller.incomeSummary({ from: "2026-11-01", to: "2026-12-01" });
    await caller.reminderList();
    await caller.markReminderSent({ id: uuid, professionalId: "evil" });
    await caller.clients();

    expect(mockService.day).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "2026-11-09",
      "user_1",
    );
    expect(mockService.createBlock).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
      { startsAt, endsAt, note: "Banco" },
    );
    expect(mockService.createAppointment).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
      { serviceId: uuid, startsAt, clientName: "Juan" },
    );
    expect(mockService.cancel).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      "Cambio de horario",
      "user_1",
    );
    expect(mockService.markAttendance).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      "no_show",
    );
    expect(mockService.attendanceStats).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "2026-11-01",
      "2026-12-01",
    );
    expect(mockService.incomeSummary).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "2026-11-01",
      "2026-12-01",
    );
    expect(mockService.reminderList).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
    );
    expect(mockService.markReminderSent).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
    );
    expect(mockService.clients).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
    );
  });

  it("rejects an attendance other than completed or no_show", async () => {
    await expect(
      as("user_1").markAttendance({ id: uuid, status: "cancelled" as never }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.markAttendance).not.toHaveBeenCalled();
  });

  it("rejects a reminder id that is not a uuid", async () => {
    await expect(
      as("user_1").markReminderSent({ id: "nope" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.markReminderSent).not.toHaveBeenCalled();
  });

  it("rejects invalid input before reaching the service", async () => {
    await expect(
      as("user_1").day({ date: "2026-02-30" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      as("user_1").createBlock({
        startsAt: new Date("2026-11-09T14:00:00Z"),
        endsAt: new Date("2026-11-09T13:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.day).not.toHaveBeenCalled();
    expect(mockService.createBlock).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated callers", async () => {
    await expect(as(null).day({ date: "2026-11-09" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("refuses anonymous historical creation and ignores forged historical owner ids", async () => {
    const startsAt = new Date(Date.now() - 365 * 86_400_000);
    const input = {
      serviceId: uuid,
      startsAt,
      clientName: "Juan",
      accountId: "foreign",
      professionalId: "foreign",
    };
    await expect(as(null).createAppointment(input)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockService.createAppointment).not.toHaveBeenCalled();
    await as("user_1").createAppointment(input);
    expect(mockService.createAppointment).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
      { serviceId: uuid, startsAt, clientName: "Juan" },
    );
  });

  it("rejects callers that have not onboarded", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(null);

    await expect(as("user_1").cancel({ id: uuid })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    expect(mockService.cancel).not.toHaveBeenCalled();
  });

  it("returns the service's elapsed-hold cancellation message to the professional", async () => {
    const message = "La reserva venció y ya no se puede cancelar.";
    mockService.cancel.mockRejectedValueOnce(
      new TRPCError({ code: "BAD_REQUEST", message }),
    );
    await expect(as("user_1").cancel({ id: uuid })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message,
    });
    expect(mockService.cancel).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      undefined,
      "user_1",
    );
  });

  it("keeps an expired account read-only but lets it cancel a booking", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      ...professionalContext,
      account: {
        ...professionalContext.account,
        accessStatus: "suspended",
      },
    });
    const caller = as("user_1");

    await expect(
      caller.createBlock({
        startsAt: new Date("2026-11-09T13:00:00Z"),
        endsAt: new Date("2026-11-09T14:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockService.createBlock).not.toHaveBeenCalled();

    await caller.cancel({ id: uuid });
    expect(mockService.cancel).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      undefined,
      "user_1",
    );

    await caller.day({ date: "2026-11-09" });
    expect(mockService.day).toHaveBeenCalled();
  });
});
