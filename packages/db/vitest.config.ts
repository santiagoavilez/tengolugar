import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "db",
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/testing/time-travel.ts"],
    // Need a real Postgres: run with `pnpm test:integration`.
    exclude: ["**/node_modules/**", "src/**/*.integration.test.ts"],
  },
});
