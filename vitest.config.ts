// Lane: C — TODO: Extend Vitest config (aliases, environment, coverage) if needed.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "client/**/*.test.ts"],
  },
});
