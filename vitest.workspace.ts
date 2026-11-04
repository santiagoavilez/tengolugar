import { defineWorkspace } from "vitest/config";

export default defineWorkspace([
  "packages/api",
  "packages/db",
  "apps/nextjs",
  "scripts/pr-guard",
]);
