import WebSocket from "ws";
import { mapT3Project, mapT3Thread } from "./mapping";
import { extractT3PairingToken, normalizeT3Endpoint } from "./endpoint";
import type { T3Adapter, T3AdapterEvent, T3Connection, T3Descriptor, T3PairingResult, T3Project } from "./types";

type JsonRpcMessage = {
  id?: string | number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: unknown;
};

export class MinimalT3Adapter implements T3Adapter {
  normalizeEndpoint = normalizeT3Endpoint;

  async getDescriptor(endpoint: string): Promise<T3Descriptor> {
    const normalized = normalizeT3Endpoint(endpoint);
    const response = await fetch(`${normalized.baseUrl}/.well-known/t3/environment`);
    if (!response.ok) {
      throw new Error(`t3 descriptor request failed with ${response.status}: ${await response.text()}`);
    }
    const payload = (await response.json()) as { environmentId?: unknown; label?: unknown };
    if (typeof payload.environmentId !== "string" || !payload.environmentId.trim()) {
      throw new Error("t3 descriptor did not include an environmentId");
    }
    return {
      environmentId: payload.environmentId,
      label: typeof payload.label === "string" && payload.label.trim() ? payload.label : payload.environmentId
    };
  }

  async pair(endpoint: string, pairingCode: string): Promise<T3PairingResult> {
    const normalized = normalizeT3Endpoint(endpoint);
    const token = extractT3PairingToken(pairingCode);
    const response = await fetch(`${normalized.baseUrl}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        subject_token: token,
        subject_token_type: "urn:t3:params:oauth:token-type:environment-bootstrap",
        requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
        scope: "orchestration:read orchestration:operate terminal:operate review:write relay:read",
        client_label: "Codex Monitor",
        client_device_type: "desktop",
        client_os: process.platform === "darwin" ? "darwin" : process.platform === "win32" ? "windows" : "linux"
      })
    });

    if (!response.ok) {
      throw new Error(`t3 pairing failed with ${response.status}: ${await response.text()}`);
    }

    const payload = (await response.json()) as { access_token?: unknown; credential?: unknown; token?: unknown; clientLabel?: unknown; label?: unknown };
    const credential =
      typeof payload.access_token === "string"
        ? payload.access_token
        : typeof payload.credential === "string"
          ? payload.credential
          : typeof payload.token === "string"
            ? payload.token
            : undefined;
    if (!credential) {
      throw new Error("t3 pairing response did not include a credential");
    }

    const clientLabel = typeof payload.clientLabel === "string" ? payload.clientLabel : typeof payload.label === "string" ? payload.label : undefined;
    return clientLabel ? { credential, clientLabel } : { credential };
  }

  connect(options: { clientId: string; endpoint: string; credential: string }): T3Connection {
    return new MinimalT3Connection(options.clientId, options.endpoint, options.credential);
  }
}

class MinimalT3Connection implements T3Connection {
  private websocket: WebSocket | undefined;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private readonly handlers = new Set<(event: T3AdapterEvent) => void>();

  constructor(
    private readonly clientId: string,
    private readonly endpoint: string,
    private readonly credential: string
  ) {}

  async connect(): Promise<void> {
    try {
      await this.emitSnapshot();
      this.emit({ type: "connected" });
      this.pollTimer = setInterval(() => {
        void this.emitSnapshot()
          .then(() => this.emit({ type: "connected" }))
          .catch((error) => this.emit({ type: "disconnected", error: error instanceof Error ? error.message : "Snapshot failed" }));
      }, 5000);
      void this.connectWebSocket().catch(() => undefined);
    } catch (error) {
      this.emit({ type: "disconnected", error: error instanceof Error ? error.message : "Connection failed" });
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
    this.websocket?.close();
    this.websocket = undefined;
  }

  async listProjects(): Promise<T3Project[]> {
    return (await this.fetchSnapshot()).projects;
  }

  onEvent(handler: (event: T3AdapterEvent) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  private async connectWebSocket(): Promise<void> {
    const normalized = normalizeT3Endpoint(this.endpoint);
    const ticketResponse = await fetch(`${normalized.baseUrl}/api/auth/websocket-ticket`, {
      headers: { authorization: `Bearer ${this.credential}` }
    });
    if (!ticketResponse.ok) {
      return;
    }
    if (!ticketResponse.headers.get("content-type")?.includes("application/json")) {
      return;
    }
    const ticketPayload = (await ticketResponse.json()) as { ticket?: unknown };
    if (typeof ticketPayload.ticket !== "string") {
      return;
    }

    const websocketUrl = new URL(normalized.websocketUrl);
    websocketUrl.searchParams.set("wsTicket", ticketPayload.ticket);
    const websocket = new WebSocket(websocketUrl);
    this.websocket = websocket;

    websocket.on("error", () => undefined);
    websocket.on("message", (data) => this.handleMessage(data.toString()));
  }

  private async emitSnapshot(): Promise<void> {
    this.emit({ type: "snapshot", snapshot: await this.fetchSnapshot() });
  }

  private async fetchSnapshot() {
    const normalized = normalizeT3Endpoint(this.endpoint);
    const response = await fetch(`${normalized.baseUrl}/api/orchestration/snapshot`, {
      headers: { authorization: `Bearer ${this.credential}` }
    });

    if (!response.ok) {
      throw new Error(`t3 snapshot request failed with ${response.status}: ${await response.text()}`);
    }

    const payload = (await response.json()) as { projects?: unknown[]; threads?: unknown[] };
    return {
      projects: (payload.projects ?? []).map((project) => mapT3Project(this.clientId, project as Record<string, unknown>)),
      threads: (payload.threads ?? []).map((thread) => mapT3Thread(this.clientId, thread as never))
    };
  }

  private handleMessage(raw: string): void {
    if (raw === "h") {
      return;
    }
    const message = JSON.parse(raw) as JsonRpcMessage;
    const event = (message.params ?? message) as {
      kind?: string;
      type?: string;
      snapshot?: { projects?: unknown[]; threads?: unknown[] };
      project?: unknown;
      projectId?: string;
      thread?: unknown;
      threadId?: string;
      payload?: { threadId?: string; id?: string; projectId?: string };
    };
    const kind = event.kind ?? event.type ?? message.method;
    if (!kind) {
      return;
    }

    switch (kind) {
      case "snapshot": {
        const snapshot = event.snapshot ?? (message.params as { projects?: unknown[]; threads?: unknown[] });
        this.emit({
          type: "snapshot",
          snapshot: {
            projects: (snapshot.projects ?? []).map((project) => mapT3Project(this.clientId, project as Record<string, unknown>)),
            threads: (snapshot.threads ?? []).map((thread) => mapT3Thread(this.clientId, thread as never))
          }
        });
        break;
      }
      case "project-upserted":
      case "shell.project.upserted":
        this.emit({ type: "projectUpserted", project: mapT3Project(this.clientId, (event.project ?? message.params) as Record<string, unknown>) });
        break;
      case "project-removed":
      case "shell.project.removed": {
        const params = (message.params ?? event) as { projectId?: string; id?: string };
        this.emit({ type: "projectRemoved", projectId: params.projectId ?? params.id ?? "" });
        break;
      }
      case "thread-upserted":
      case "shell.thread.upserted":
        this.emit({ type: "threadUpserted", thread: mapT3Thread(this.clientId, (event.thread ?? message.params) as never) });
        break;
      case "thread-removed":
      case "shell.thread.removed": {
        const params = (message.params ?? event) as { threadId?: string; id?: string; payload?: { threadId?: string; id?: string } };
        this.emit({ type: "threadRemoved", threadId: params.threadId ?? params.id ?? params.payload?.threadId ?? params.payload?.id ?? "" });
        break;
      }
      case "thread.archived":
      case "thread.deleted":
      case "shell.thread.archived": {
        const params = (message.params ?? event) as { threadId?: string; id?: string; payload?: { threadId?: string; id?: string } };
        this.emit({ type: "threadArchived", threadId: params.threadId ?? params.id ?? params.payload?.threadId ?? params.payload?.id ?? "" });
        break;
      }
      case "vcs.context.updated": {
        const params = message.params as { threadId?: string; vcs?: never };
        if (params.threadId && params.vcs) {
          this.emit({ type: "vcsContextUpdated", threadId: params.threadId, vcs: params.vcs });
        }
        break;
      }
    }
  }

  private emit(event: T3AdapterEvent): void {
    for (const handler of this.handlers) {
      handler(event);
    }
  }
}
