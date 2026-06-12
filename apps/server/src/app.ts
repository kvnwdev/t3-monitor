import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { serveStatic } from "@hono/node-server/serve-static";
import type { T3Adapter } from "@codex-monitor/t3-adapter";
import type { AppDb } from "./db";
import { authConfigMiddleware, authRoutes, requirePageAuth, type AppVariables } from "./auth/auth";
import { MonitorHub } from "./monitor/hub";
import { createApiRoutes } from "./routes/api";
import type { RuntimeConfig } from "./runtime-config";
import { MonitorStore } from "./store";
import { T3ConnectionManager } from "./t3/manager";

export type AppDeps = {
  config: RuntimeConfig;
  db: AppDb;
  store: MonitorStore;
  hub: MonitorHub;
  t3Manager: T3ConnectionManager;
  adapter: T3Adapter;
  webDistDir?: string;
};

export function createApp(deps: AppDeps) {
  const app = new Hono<{ Variables: AppVariables }>();
  app.use("*", secureHeaders());

  if (deps.config.status.ready) {
    app.use("*", authConfigMiddleware(deps.config, deps.db));
    app.use("/auth/*", authRoutes());
  } else {
    app.all("/auth/*", (c) => c.json({ error: "setup_required", config: deps.config.status }, 503));
  }

  app.route("/api", createApiRoutes(deps));

  const webDistDir = deps.webDistDir ?? defaultWebDistDir();
  app.use("/assets/*", serveStatic({ root: webDistDir }));
  app.get("/", requirePageAuth(deps.config), serveStatic({ path: path.join(webDistDir, "index.html") }));
  app.get("/setup", requirePageAuth(deps.config), serveStatic({ path: path.join(webDistDir, "index.html") }));
  app.get("*", requirePageAuth(deps.config), serveStatic({ path: path.join(webDistDir, "index.html") }));

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "internal_server_error" }, 500);
  });

  return app;
}

export function createAppDeps(input: {
  config: RuntimeConfig;
  db: AppDb;
  adapter: T3Adapter;
}): AppDeps {
  const store = new MonitorStore(input.db);
  const hub = new MonitorHub();
  const t3Manager = new T3ConnectionManager(input.adapter, store, hub, input.config.codexMonitorSecret);
  t3Manager.hydrateFromStore();
  return {
    config: input.config,
    db: input.db,
    store,
    hub,
    t3Manager,
    adapter: input.adapter
  };
}

function defaultWebDistDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(currentDir, "../../web/dist");
}
