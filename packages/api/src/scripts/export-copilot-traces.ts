/**
 * `pnpm copilot:export-traces`: prints draft live-eval samples from the copilot
 * calls that failed or whose card was discarded (odd/tasks/copilot-traces.md).
 * Reads every account's masked traces; review each draft before adding it.
 */
import { db } from "@acme/db/client";

import { TRACE_RETENTION_MS } from "../modules/booking/agenda-copilot-trace";
import { draftSamples } from "../modules/booking/agenda-copilot-trace-export";
import { createAgendaCopilotTraceRepository } from "../modules/booking/agenda-copilot-trace.repository";

try {
  const traces = await createAgendaCopilotTraceRepository(db).listForReview(
    new Date(Date.now() - TRACE_RETENTION_MS),
  );
  process.stdout.write(draftSamples(traces));
} catch (error) {
  console.error(
    "Could not read copilot traces:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
}
// The client keeps its pool open.
process.exit();
