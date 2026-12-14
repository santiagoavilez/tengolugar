// @vitest-environment node
import type * as ClerkServer from "@clerk/nextjs/server";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

import "../middleware";

const authorize = vi.hoisted(() => vi.fn());
vi.mock("@clerk/nextjs/server", async (importOriginal) => {
  const actual = await importOriginal<typeof ClerkServer>();
  return {
    ...actual,
    clerkMiddleware: (handler: (...args: never[]) => unknown) => {
      authorize.mockImplementation(handler);
      return vi.fn();
    },
  };
});

it.each([
  ["/api/deposit-proof", false],
  ["/api/deposit-proof/client?token=private-booking-token", false],
  ["/api/deposit-proof/client/extra", true],
  ["/api/deposit-proof/123e4567-e89b-42d3-a456-426614174000", true],
])(
  "keeps only the exact token endpoints public (%s)",
  async (path, protectedRoute) => {
    const protect = vi.fn();
    await authorize({ protect }, new NextRequest(`https://localhost${path}`));
    expect(protect).toHaveBeenCalledTimes(protectedRoute ? 1 : 0);
  },
);

// Every route is private unless the middleware lists it: a new public
// exception must show up here and be reviewed (SEC-002).
it.each([
  ["/agenda", true],
  ["/admin", true],
  ["/agenda/clientes", true],
  ["/api/anything-new", true],
  ["/api/cron", false],
  ["/api/trpc/booking.list", false],
  ["/api/og/some-slug", false],
  ["/api/version", false],
  ["/", false],
  ["/sign-in", false],
  ["/probar", false],
  ["/empezar", false],
  ["/some-slug", false],
  ["/reserva/some-token", false],
  ["/reserva/some-token/extra", true],
])("public only where listed (%s)", async (path, protectedRoute) => {
  const protect = vi.fn();
  await authorize({ protect }, new NextRequest(`https://localhost${path}`));
  expect(protect).toHaveBeenCalledTimes(protectedRoute ? 1 : 0);
});
