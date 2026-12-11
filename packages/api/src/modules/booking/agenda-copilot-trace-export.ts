/** One trace to review, as `listForReview` returns it. */
export interface TraceForReview {
  id: string;
  prompt: string;
  calls: { name: string; arguments: string | null }[];
  promptVersion: string;
  createdAt: Date;
  outcome: string | null;
  resolution: string | null;
}

const describeCall = ({ name, arguments: args }: TraceForReview["calls"][0]) =>
  `  // ${name} ${args ?? "(unreadable arguments)"}`;

const draft = (trace: TraceForReview) => {
  const short = trace.id.slice(0, 8);
  return [
    `  // Trace ${short}, ${trace.createdAt.toISOString().slice(0, 10)}, outcome ${trace.outcome ?? "none"}, resolution ${trace.resolution ?? "none"}, prompt version ${trace.promptVersion}.`,
    ...(trace.calls.length
      ? trace.calls.map(describeCall)
      : ["  // No tool call."]),
    "  {",
    `    id: "trace-${short}",`,
    `    prompt: ${JSON.stringify(trace.prompt)},`,
    "    check: () => false,",
    "  },",
  ];
};

/**
 * Draft `SAMPLES` entries for `agenda-copilot.live.test.ts`. They are only a
 * starting point: the user renames the pseudonyms, fixes the dates and writes
 * each check before adding one.
 */
export function draftSamples(traces: TraceForReview[]) {
  if (!traces.length)
    return "// No failed or discarded copilot traces in the last 30 days.\n";
  return [
    "// Draft samples for agenda-copilot.live.test.ts: rename each Cliente_xxxxxx,",
    "// move the date to the eval's today (2026-11-01) and write the check before adding.",
    ...traces.flatMap(draft),
    "",
  ].join("\n");
}
