import { serve } from "@hono/node-server";
import type { Server as HttpServer } from "node:http";
import { MinimalT3Adapter } from "@codex-monitor/t3-adapter";
import { createApp, createAppDeps } from "./app";
import { createDatabase } from "./db";
import { loadRuntimeConfig } from "./runtime-config";
import { attachMonitorWebSocket } from "./ws/server";

const config = loadRuntimeConfig();
const { db } = createDatabase(config.databasePath);
const deps = createAppDeps({ config, db, adapter: new MinimalT3Adapter() });
const app = createApp(deps);

const server = serve(
  {
    fetch: app.fetch,
    port: config.port
  },
  (info) => {
    console.log(`codex-monitor listening on http://localhost:${info.port}`);
    if (!config.status.ready) {
      console.log(`setup required: missing ${config.status.missing.join(", ")}`);
    }
  }
);

attachMonitorWebSocket(server as HttpServer, { config, db, hub: deps.hub });
