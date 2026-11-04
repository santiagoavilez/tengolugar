import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "pr-guard",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
