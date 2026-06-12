import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:4311",
      "/auth": "http://localhost:4311",
      "/ws": {
        target: "ws://localhost:4311",
        ws: true
      }
    }
  }
});
