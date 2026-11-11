import { createTRPCClient, httpBatchStreamLink } from "@trpc/client";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import SuperJSON from "superjson";
import { describe, expect, it, vi } from "vitest";

import type { AppRouter } from "@acme/api";
import { appRouter } from "@acme/api";

import { errorMessage } from "../trpc-error";

// The real router and error formatter, over the same link the app uses. The
// input is rejected before any resolver runs; the only write is the abuse
// counter of the public mutation, answered here as a first hit.
vi.mock("@acme/db/client", () => ({
  db: {
    insert: () => ({
      values: () => ({
        onConflictDoUpdate: () => ({
          returning: () => Promise.resolve([{ count: 1 }]),
        }),
      }),
    }),
  },
}));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));

const client = createTRPCClient<AppRouter>({
  links: [
    httpBatchStreamLink({
      transformer: SuperJSON,
      url: "http://test/api/trpc",
      fetch: (url, init) =>
        fetchRequestHandler({
          endpoint: "/api/trpc",
          req: new Request(url, init as RequestInit),
          router: appRouter,
          createContext: () => ({ auth: {}, db: {} }) as never,
        }),
    }),
  ],
});

describe("errorMessage over the wire", () => {
  it("reads the server's zod issue, not the serialized payload", async () => {
    const error = await client.publicBooking.create
      .mutate({
        slug: "ciro",
        serviceId: "00000000-0000-4000-8000-000000000000",
        startsAt: new Date("2026-11-09T13:00:00Z"),
        clientName: "   ",
        clientPhone: "5492984123456",
      })
      .catch((e: unknown) => e);

    expect(errorMessage(error as Error)).toBe("Ingresá tu nombre");
  });
});
