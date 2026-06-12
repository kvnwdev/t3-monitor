import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts", "apps/*/src/**/*.test.tsx"],
    globals: false,
    pool: "threads"
  },
  resolve: {
    alias: {
      "@codex-monitor/shared": new URL("./packages/shared/src/index.ts", import.meta.url).pathname,
      "@codex-monitor/t3-adapter": new URL("./packages/t3-adapter/src/index.ts", import.meta.url).pathname
    }
  }
});
