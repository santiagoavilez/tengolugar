// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "./route";

const resetDemo = vi.hoisted(() => vi.fn());
vi.mock("@acme/api", () => ({ resetDemo }));
vi.mock("~/env", () => ({ env: { CRON_SECRET: "test-cron-secret" } }));

beforeEach(() => {
  resetDemo.mockClear();
});

it.each([
  { reason: "missing authorization", headers: undefined },
  {
    reason: "invalid authorization",
    headers: { authorization: "Bearer invalid-test-secret" },
  },
])("rejects $reason without resetting the demo", async ({ headers }) => {
  const response = await GET(
    new Request("http://localhost/api/cron/reset-demo", { headers }),
  );

  expect(response.status).toBe(401);
  expect(resetDemo).not.toHaveBeenCalled();
});
