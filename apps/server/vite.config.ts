import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "node22",
    ssr: true,
    outDir: "dist",
    emptyOutDir: true,
    lib: {
      entry: "src/index.ts",
      formats: ["es"]
    },
    rollupOptions: {
      external: [
        "better-sqlite3",
        "ws",
        "@auth/core",
        "@auth/core/providers/github",
        "@auth/drizzle-adapter",
        "@hono/auth-js",
        "@hono/node-server",
        "@hono/node-server/serve-static",
        "drizzle-orm",
        "drizzle-orm/better-sqlite3",
        "drizzle-orm/sqlite-core",
        "hono"
      ],
      output: {
        entryFileNames: "index.js"
      }
    }
  }
});
