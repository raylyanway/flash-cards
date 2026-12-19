import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    include: ["tests/**/*.test.{js,ts}"],
    coverage: {
      provider: "v8",
      include: [
        "src/utils/cardProgress.ts",
        "src/utils/csv.ts",
        "src/utils/speech.ts",
      ],
      reporter: ["text", "html", "json-summary"],
      thresholds: {
        lines: 90,
        branches: 85,
        functions: 90,
        statements: 90,
      },
    },
  },
});
