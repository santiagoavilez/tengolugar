import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "api-integration",
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // One shared database: files must not reset it under each other.
    fileParallelism: false,
  },
});
