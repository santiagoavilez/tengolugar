import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "api",
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Integration tests need a real Postgres instance; keep the unit run DB-free.
    exclude: ["**/node_modules/**", "src/**/*.integration.test.ts"],
  },
});
