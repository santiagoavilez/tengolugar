// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

import { GET } from "./route";

const pruneDepositProofs = vi.hoisted(() => vi.fn());
const env = vi.hoisted(() => ({ CRON_SECRET: "" }));
vi.mock("@acme/api", () => ({ pruneDepositProofs }));
vi.mock("~/env", () => ({ env }));

const run = (authorization?: string) =>
  GET(
    new Request("http://localhost/api/cron/prune-deposit-proofs", {
      headers: authorization ? { authorization } : undefined,
    }),
  );

beforeEach(() => {
  env.CRON_SECRET = "cron-secret";
  vi.resetAllMocks();
});

it("fails closed for missing or wrong Bearer authorization and an unset secret", async () => {
  expect((await run()).status).toBe(401);
  expect((await run("Bearer wrong")).status).toBe(401);
  env.CRON_SECRET = "";
  expect((await run("Bearer cron-secret")).status).toBe(401);
  expect(pruneDepositProofs).not.toHaveBeenCalled();
});

it("returns the prune summary for an authenticated cron run", async () => {
  const counts = { candidates: 3, deleted: 2, cleared: 1, failed: 1 };
  pruneDepositProofs.mockResolvedValue(counts);
  const response = await run("Bearer cron-secret");
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual(counts);
  expect(pruneDepositProofs).toHaveBeenCalledOnce();
});

it("reports a failed run without returning internal errors", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    pruneDepositProofs.mockRejectedValue(new Error("private detail"));
    const response = await run("Bearer cron-secret");
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("private detail");
    expect(log).toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});
