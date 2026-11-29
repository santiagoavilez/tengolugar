// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "./route";

const runDepositHoldJob = vi.hoisted(() => vi.fn());
const env = vi.hoisted(() => ({ CRON_SECRET: "" }));
vi.mock("@acme/api", () => ({ runDepositHoldJob }));
vi.mock("~/env", () => ({ env }));

const run = (authorization?: string) =>
  GET(
    new Request("http://localhost/api/cron/deposit-holds", {
      headers: authorization ? { authorization } : undefined,
    }),
  );

beforeEach(() => {
  env.CRON_SECRET = "cron-secret";
  vi.resetAllMocks();
});

it("fails closed for missing or wrong authorization or missing secret", async () => {
  expect((await run()).status).toBe(401);
  expect((await run("Bearer wrong")).status).toBe(401);
  env.CRON_SECRET = "";
  expect((await run("Bearer cron-secret")).status).toBe(401);
  expect(runDepositHoldJob).not.toHaveBeenCalled();
});

it("returns counts for an authenticated run", async () => {
  const counts = {
    expired: 2,
    expirySent: 1,
    remindersSent: 1,
    dropped: 0,
    failed: 0,
    unconfirmed: 0,
  };
  runDepositHoldJob.mockResolvedValue(counts);
  const response = await run("Bearer cron-secret");
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual(counts);
  expect(runDepositHoldJob).toHaveBeenCalledOnce();
});
