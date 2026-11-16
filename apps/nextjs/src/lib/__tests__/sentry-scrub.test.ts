import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";

import { scrubSentryEvent } from "../sentry-scrub";

describe("scrubSentryEvent", () => {
  it("drops the query params a database error carries (phones, names)", () => {
    const event = {
      type: undefined,
      message: "Failed query: select 1\nparams: 5491155501234,Juan",
      exception: {
        values: [
          {
            type: "TRPCError",
            value: "Failed query: x\nparams: 5491155501234",
          },
          { type: "Error", value: "Failed query: x\nparams: Juan,Pérez" },
          { type: "Error" },
        ],
      },
    } satisfies ErrorEvent;

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.message).toBe("Failed query: select 1");
    expect(scrubbed.exception?.values?.map((v) => v.value)).toEqual([
      "Failed query: x",
      "Failed query: x",
      undefined,
    ]);
  });

  it("drops the client's IP and the console breadcrumbs (raw log text)", () => {
    const event = {
      type: undefined,
      user: { ip_address: "181.1.2.3" },
      breadcrumbs: [
        { category: "console", message: "params: 5491155501234" },
        { category: "http", message: "GET /api/trpc" },
      ],
    } satisfies ErrorEvent;

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.user).toEqual({});
    expect(scrubbed.breadcrumbs).toEqual([
      { category: "http", message: "GET /api/trpc" },
    ]);
  });

  it("keeps only the request URL: no query string, body, headers or cookies", () => {
    const event = {
      type: undefined,
      request: {
        url: 'https://tengolugar.com/api/trpc/booking.create?input={"phone":"5491155501234"}',
        query_string: 'input={"phone":"5491155501234"}',
        data: { phone: "5491155501234" },
        headers: { "x-forwarded-for": "181.1.2.3", "user-agent": "Chrome" },
        cookies: { __session: "jwt" },
        env: { REMOTE_ADDR: "181.1.2.3" },
      },
    } satisfies ErrorEvent;

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.request).toEqual({
      url: "https://tengolugar.com/api/trpc/booking.create",
    });
  });
});
