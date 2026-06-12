import { z } from "zod";
import { Hono } from "hono";
import { displayPreferencesSchema, monitorProjectSchema } from "@codex-monitor/shared";
import type { T3Adapter } from "@codex-monitor/t3-adapter";
import type { RuntimeConfig } from "../runtime-config";
import { MonitorStore, toMonitorClient } from "../store";
import type { MonitorHub } from "../monitor/hub";
import type { T3ConnectionManager } from "../t3/manager";
import { encryptCredential } from "../security/encryption";
import { requireAuth, type AppVariables } from "../auth/auth";

const createClientSchema = z.object({
  label: z.string().trim().max(80).optional().default(""),
  endpoint: z.string().trim().min(1).max(300)
});

const pairClientSchema = z.object({
  pairingCode: z.string().trim().min(1)
});

const watchesSchema = z.object({
  watches: z.array(monitorProjectSchema)
});

export function createApiRoutes(deps: {
  config: RuntimeConfig;
  store: MonitorStore;
  hub: MonitorHub;
  t3Manager: T3ConnectionManager;
  adapter: T3Adapter;
}) {
  const api = new Hono<{ Variables: AppVariables }>();

  api.get("/health", (c) =>
    c.json({
      ok: true,
      configReady: deps.config.status.ready,
      dataDir: deps.config.dataDir,
      databasePath: deps.config.databasePath
    })
  );

  api.get("/config/status", (c) => c.json(deps.config.status));

  api.use("*", requireAuth(deps.config));

  api.get("/session", (c) =>
    c.json({
      authenticated: true,
      user: c.get("currentUser")
    })
  );

  api.get("/clients", (c) => {
    const liveClientsById = new Map(deps.hub.snapshot().clients.map((client) => [client.id, client]));
    const clients = deps.store.listClients().map((client) => liveClientsById.get(client.id) ?? toMonitorClient(client));
    return c.json({ clients });
  });

  api.post("/clients", async (c) => {
    const input = createClientSchema.parse(await c.req.json());
    const endpoint = deps.adapter.normalizeEndpoint(input.endpoint).baseUrl;
    let descriptor;
    try {
      descriptor = await deps.adapter.getDescriptor(endpoint);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not read t3 descriptor";
      return c.json({ error: "descriptor_failed", message }, 400);
    }
    const existingClient = deps.store.findClientByRemoteEnvironmentId(descriptor.environmentId) ?? deps.store.findClientByEndpoint(endpoint);
    if (existingClient) {
      deps.store.updateClient(existingClient.id, {
        endpoint,
        label: input.label.trim() || descriptor.label,
        remoteEnvironmentId: descriptor.environmentId
      });
      const updatedClient = deps.store.getClient(existingClient.id) ?? existingClient;
      deps.hub.upsertClient(toMonitorClient(updatedClient));
      return c.json({ client: toMonitorClient(updatedClient), existing: true });
    }

    const client = deps.store.createClient({
      label: input.label.trim() || descriptor.label,
      endpoint,
      remoteEnvironmentId: descriptor.environmentId
    });
    deps.hub.upsertClient(toMonitorClient(client));
    return c.json({ client: toMonitorClient(client), existing: false }, 201);
  });

  api.post("/clients/:id/pair", async (c) => {
    const client = deps.store.getClient(c.req.param("id"));
    if (!client) {
      return c.json({ error: "not_found" }, 404);
    }
    if (!deps.config.codexMonitorSecret) {
      return c.json({ error: "missing_secret" }, 503);
    }

    const input = pairClientSchema.parse(await c.req.json());
    let result;
    try {
      result = await deps.adapter.pair(client.endpoint, input.pairingCode);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Pairing failed";
      return c.json({ error: "pairing_failed", message }, 400);
    }
    deps.store.storeCredential(client.id, encryptCredential(deps.config.codexMonitorSecret, result.credential));
    if (result.clientLabel) {
      deps.store.updateClient(client.id, { label: result.clientLabel });
    }
    await deps.t3Manager.reconnectClient(client.id);
    return c.json({ paired: true, client: toMonitorClient(deps.store.getClient(client.id) ?? client) });
  });

  api.delete("/clients/:id", async (c) => {
    const clientId = c.req.param("id");
    deps.store.deleteClient(clientId);
    await deps.t3Manager.removeClient(clientId);
    return c.json({ deleted: true });
  });

  api.get("/clients/:id/projects", async (c) => {
    const clientId = c.req.param("id");
    try {
      const projects = await deps.t3Manager.listProjects(clientId);
      return c.json({ projects });
    } catch (error) {
      const projects = deps.store.listWatchedProjects().filter((project) => project.clientId === clientId);
      const message = error instanceof Error ? error.message : "Project discovery failed";
      return c.json({ projects, warning: message });
    }
  });

  api.put("/watches", async (c) => {
    const input = watchesSchema.parse(await c.req.json());
    deps.store.replaceWatchedProjects(input.watches);
    deps.hub.hydrate({
      ...deps.hub.snapshot(),
      projects: input.watches,
      threads: []
    });
    await deps.t3Manager.reconnectAll();
    return c.json({ watches: input.watches });
  });

  api.get("/watches", (c) => c.json({ watches: deps.store.listWatchedProjects() }));

  api.get("/preferences", (c) => c.json({ preferences: deps.store.getPreferences() }));

  api.put("/preferences", async (c) => {
    const preferences = deps.store.setPreferences(displayPreferencesSchema.parse(await c.req.json()));
    deps.hub.updatePreferences(preferences);
    return c.json({ preferences });
  });

  return api;
}
