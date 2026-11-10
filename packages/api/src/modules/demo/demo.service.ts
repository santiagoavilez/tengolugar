import { TRPCError } from "@trpc/server";

import type { DemoRepository } from "./demo.repository";
import { buildDemoSeed } from "./demo-seed";

export interface DemoServiceDeps {
  repository: Pick<DemoRepository, "replaceDemoAccount" | "hasDemoAccount">;
  /** Clerk user that owns the demo; null = the demo is off. Read per call. */
  demoUserId: () => string | null;
  /** One-time Clerk sign-in token for a user (Backend API). */
  createSignInToken?: (userId: string) => Promise<string>;
  now?: () => Date;
}

const off = () =>
  new TRPCError({ code: "NOT_FOUND", message: "La demo no está disponible" });

export const createDemoService = ({
  repository,
  demoUserId,
  createSignInToken = () => Promise.reject(off()),
  now = () => new Date(),
}: DemoServiceDeps) => {
  /** Nightly: the demo barber back to a fresh, believable agenda. */
  const reset = async () => {
    const userId = demoUserId();
    if (!userId) return { skipped: true as const };
    const result = await repository.replaceDemoAccount(
      userId,
      buildDemoSeed(now()),
    );
    return { skipped: false as const, ...result };
  };

  /**
   * A ticket that signs the visitor in as the demo barber. Always that user:
   * nothing from the request can choose who it is for.
   */
  const startSession = async () => {
    const userId = demoUserId();
    if (!userId) throw off();
    // Never seeded yet (a fresh deploy before the first night): without an
    // account the panel would show onboarding, which the demo cannot finish.
    if (!(await repository.hasDemoAccount(userId)))
      await repository.replaceDemoAccount(userId, buildDemoSeed(now()));
    try {
      return { ticket: await createSignInToken(userId) };
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      // Clerk's own error is English and says nothing useful to a visitor.
      console.error("demo sign-in token failed", error);
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "No pudimos abrir la demo. Probá de nuevo en un momento.",
      });
    }
  };

  return { reset, startSession };
};

export type DemoService = ReturnType<typeof createDemoService>;
