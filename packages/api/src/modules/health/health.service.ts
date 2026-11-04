export interface HealthServiceDeps {
  /** Injected clock so the service stays deterministic in tests. */
  now: () => Date;
}

/**
 * Minimal example of the service layer: a factory function receiving its
 * dependencies. Real modules also receive a repository (Drizzle queries only);
 * this one has no persistence, so it has none.
 */
export const createHealthService = ({ now }: HealthServiceDeps) => {
  const check = () => ({
    status: "ok" as const,
    timestamp: now().toISOString(),
  });

  return { check };
};

export type HealthService = ReturnType<typeof createHealthService>;
