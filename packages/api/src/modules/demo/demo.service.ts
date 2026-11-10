import type { DemoRepository } from "./demo.repository";
import { buildDemoSeed } from "./demo-seed";

export interface DemoServiceDeps {
  repository: Pick<DemoRepository, "replaceDemoAccount">;
  /** Clerk user that owns the demo; null = the demo is off. */
  demoUserId: string | null;
  now?: () => Date;
}

export const createDemoService = ({
  repository,
  demoUserId,
  now = () => new Date(),
}: DemoServiceDeps) => {
  /** Nightly: the demo barber back to a fresh, believable agenda. */
  const reset = async () => {
    if (!demoUserId) return { skipped: true as const };
    const result = await repository.replaceDemoAccount(
      demoUserId,
      buildDemoSeed(now()),
    );
    return { skipped: false as const, ...result };
  };

  return { reset };
};

export type DemoService = ReturnType<typeof createDemoService>;
