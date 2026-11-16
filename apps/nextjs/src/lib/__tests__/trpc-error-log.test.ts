import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";

import { trpcErrorLog, trpcErrorTags } from "../trpc-error-log";

describe("trpcErrorLog", () => {
  it("skips expected client errors (4xx)", () => {
    for (const code of [
      "BAD_REQUEST",
      "NOT_FOUND",
      "CONFLICT",
      "UNAUTHORIZED",
    ] as const) {
      expect(trpcErrorLog(new TRPCError({ code }), "x.y")).toBeNull();
    }
  });

  it("drops the query params a database error carries (phones, names)", () => {
    const cause = Object.assign(
      new Error(
        'Failed query: insert into "booking" ("client_phone") values ($1)\nparams: 5491155501234,Juan',
      ),
      { cause: { code: "23502" } },
    );
    const log = trpcErrorLog(
      new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: cause.message,
        cause,
      }),
      "publicBooking.create",
    );

    expect(log).toEqual({
      path: "publicBooking.create",
      code: "INTERNAL_SERVER_ERROR",
      message:
        'Failed query: insert into "booking" ("client_phone") values ($1)',
      pgCode: "23502",
    });
    expect(JSON.stringify(log)).not.toContain("5491155501234");
  });

  it("keeps the message of a plain server error", () => {
    expect(
      trpcErrorLog(
        new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "boom" }),
        undefined,
      ),
    ).toEqual({
      path: undefined,
      code: "INTERNAL_SERVER_ERROR",
      message: "boom",
      pgCode: undefined,
    });
  });
});

describe("trpcErrorTags", () => {
  const bookingId = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

  it("tags the path, the barber's account and the booking a booking.* call acts on", () => {
    expect(
      trpcErrorTags(
        "booking.cancel",
        { id: bookingId },
        { accountId: "acc_1" },
      ),
    ).toEqual({ trpcPath: "booking.cancel", accountId: "acc_1", bookingId });
  });

  it("never tags the id of another module or a non-uuid input", () => {
    expect(trpcErrorTags("service.update", { id: bookingId }, {})).toEqual({
      trpcPath: "service.update",
    });
    expect(
      trpcErrorTags("booking.cancel", { id: "5491155501234" }, {}),
    ).toEqual({ trpcPath: "booking.cancel" });
  });

  it("tags only the path of a public call (its token is a secret)", () => {
    expect(
      trpcErrorTags("publicBooking.cancel", { token: "secret" }, undefined),
    ).toEqual({ trpcPath: "publicBooking.cancel" });
  });
});
