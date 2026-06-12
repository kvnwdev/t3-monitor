import { describe, expect, it } from "vitest";
import { authedInit, createTestServer } from "./helpers";

describe("api routes", () => {
  it("returns config checklist without secret values", async () => {
    const { app } = createTestServer({
      status: {
        ready: false,
        missing: ["CODEX_MONITOR_SECRET"],
        flags: {
          githubClientId: true,
          githubClientSecret: true,
          authSecret: true,
          codexMonitorSecret: false,
          githubAllowedUsers: true
        }
      },
      codexMonitorSecret: undefined
    });

    const response = await app.request("/api/config/status");
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(JSON.stringify(json)).not.toContain("secret");
    expect(json.missing).toEqual(["CODEX_MONITOR_SECRET"]);
  });

  it("guards protected routes", async () => {
    const { app } = createTestServer();

    const response = await app.request("/api/clients");

    expect(response.status).toBe(401);
  });

  it("guards the setup snapshot route", async () => {
    const { app } = createTestServer();

    const response = await app.request("/api/setup");

    expect(response.status).toBe(401);
  });

  it("creates and deletes clients without returning credentials", async () => {
    const { app } = createTestServer();

    const createResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Office Mini", endpoint: "mini.local:3000" })
      })
    );
    const created = await createResponse.json();

    expect(createResponse.status).toBe(201);
    expect(created.client.endpoint).toBe("http://mini.local:3000");
    expect(JSON.stringify(created)).not.toContain("credential");

    const listResponse = await app.request("/api/clients", authedInit());
    const listed = await listResponse.json();
    expect(listed.clients).toHaveLength(1);

    const deleteResponse = await app.request(`/api/clients/${created.client.id}`, authedInit({ method: "DELETE" }));
    expect(deleteResponse.status).toBe(200);
  });

  it("reuses an existing client for the same remote t3 environment", async () => {
    const { app } = createTestServer();

    const firstResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: "localhost:3773" })
      })
    );
    const first = await firstResponse.json();

    const secondResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "MacBook", endpoint: "192.168.0.178:3773" })
      })
    );
    const second = await secondResponse.json();

    expect(firstResponse.status).toBe(201);
    expect(secondResponse.status).toBe(200);
    expect(second.existing).toBe(true);
    expect(second.client.id).toBe(first.client.id);

    const listResponse = await app.request("/api/clients", authedInit());
    const listed = await listResponse.json();
    expect(listed.clients).toHaveLength(1);
    expect(listed.clients[0].endpoint).toBe("http://192.168.0.178:3773");
  });

  it("persists watched projects and preferences", async () => {
    const { app } = createTestServer();
    const createResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Office Mini", endpoint: "mini.local:3000" })
      })
    );
    const created = await createResponse.json();

    const watchResponse = await app.request(
      "/api/watches",
      authedInit({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watches: [{ id: "p1", clientId: created.client.id, title: "Core Remote", groupTitle: "Core" }] })
      })
    );
    expect(watchResponse.status).toBe(200);

    const watchListResponse = await app.request("/api/watches", authedInit());
    const watchList = await watchListResponse.json();
    expect(watchList.watches).toEqual([{ id: "p1", clientId: created.client.id, title: "Core Remote", groupTitle: "Core" }]);

    const preferenceResponse = await app.request(
      "/api/preferences",
      authedInit({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ density: "compact", showVcsContext: false, archivedFadeMs: 1000 })
      })
    );
    const preferences = await preferenceResponse.json();
    expect(preferences.preferences.density).toBe("compact");
  });

  it("returns a typed setup snapshot with discovered projects", async () => {
    const { app, adapter } = createTestServer();
    const createResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Office Mini", endpoint: "mini.local:3000" })
      })
    );
    const created = await createResponse.json();
    const clientId = created.client.id as string;
    adapter.setSnapshot(clientId, {
      projects: [{ id: "p1", clientId, title: "codex-monitor" }],
      threads: []
    });
    await app.request(
      `/api/clients/${clientId}/pair`,
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pairingCode: "pair-code" })
      })
    );
    await app.request(
      "/api/watches",
      authedInit({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watches: [{ id: "p1", clientId, title: "codex-monitor", groupTitle: "Monitor" }] })
      })
    );

    const response = await app.request("/api/setup", authedInit());
    const snapshot = await response.json();

    expect(response.status).toBe(200);
    expect(snapshot.config.ready).toBe(true);
    expect(snapshot.clients).toHaveLength(1);
    expect(snapshot.watchedProjects).toEqual([{ id: "p1", clientId, title: "codex-monitor", groupTitle: "Monitor" }]);
    expect(snapshot.discoveredProjects).toEqual([{ id: "p1", clientId, title: "codex-monitor", groupTitle: "Monitor", source: "discovered" }]);
    expect(snapshot.preferences.density).toBe("comfortable");
  });

  it("keeps watched projects in setup when discovery fails", async () => {
    const { app, deps } = createTestServer();
    const createResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Office Mini", endpoint: "mini.local:3000" })
      })
    );
    const created = await createResponse.json();
    const clientId = created.client.id as string;
    await app.request(
      "/api/watches",
      authedInit({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watches: [{ id: "p1", clientId, title: "codex-monitor", groupTitle: "Monitor" }] })
      })
    );
    deps.t3Manager.listProjects = async () => {
      throw new Error("offline");
    };

    const response = await app.request("/api/setup", authedInit());
    const snapshot = await response.json();

    expect(response.status).toBe(200);
    expect(snapshot.discoveredProjects).toEqual([{ id: "p1", clientId, title: "codex-monitor", groupTitle: "Monitor", source: "watched" }]);
  });

  it("does not block watch persistence on reconnect", async () => {
    const { app, deps } = createTestServer();
    const createResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Office Mini", endpoint: "mini.local:3000" })
      })
    );
    const created = await createResponse.json();
    const clientId = created.client.id as string;
    let reconnectStarted = false;
    deps.t3Manager.reconnectAll = async () => {
      reconnectStarted = true;
      await new Promise(() => undefined);
    };

    const response = await app.request(
      "/api/watches",
      authedInit({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watches: [{ id: "p1", clientId, title: "codex-monitor", groupTitle: "Monitor" }] })
      })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(reconnectStarted).toBe(true);
    expect(payload.watches).toEqual([{ id: "p1", clientId, title: "codex-monitor", groupTitle: "Monitor" }]);
  });

  it("removes watched threads that disappear from a later t3 snapshot", async () => {
    const { app, deps, adapter } = createTestServer();
    const createResponse = await app.request(
      "/api/clients",
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "Office Mini", endpoint: "mini.local:3000" })
      })
    );
    const created = await createResponse.json();
    const clientId = created.client.id as string;

    await app.request(
      `/api/clients/${clientId}/pair`,
      authedInit({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pairingCode: "pair-code" })
      })
    );
    await app.request(
      "/api/watches",
      authedInit({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ watches: [{ id: "p1", clientId, title: "codex-monitor", groupTitle: "codex-monitor" }] })
      })
    );

    const project = { id: "p1", clientId, title: "codex-monitor" };
    adapter.emit(clientId, {
      type: "snapshot",
      snapshot: {
        projects: [project],
        threads: [
          {
            id: "t1",
            clientId,
            projectId: "p1",
            title: "Create Project Agents Guide",
            archived: false,
            signals: { hasPendingApprovals: false, hasPendingUserInput: false, hasActionableProposedPlan: false }
          }
        ]
      }
    });
    expect(deps.hub.snapshot().threads.map((thread) => thread.title)).toEqual(["Create Project Agents Guide"]);

    adapter.emit(clientId, {
      type: "snapshot",
      snapshot: {
        projects: [project],
        threads: []
      }
    });
    expect(deps.hub.snapshot().threads).toEqual([]);
  });
});
