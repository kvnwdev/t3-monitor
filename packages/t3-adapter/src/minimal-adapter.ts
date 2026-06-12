import WebSocket from "ws";
import type { VcsContext } from "@codex-monitor/shared";
import { mapT3Project, mapT3Thread, mapT3VcsStatus } from "./mapping";
import { extractT3PairingToken, normalizeT3Endpoint } from "./endpoint";
import type { T3Adapter, T3AdapterEvent, T3Connection, T3Descriptor, T3PairingResult, T3Project, T3Snapshot, T3Thread } from "./types";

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
  private readonly projectWorkspaceRoots = new Map<string, string>();
  private readonly threadCwds = new Map<string, string>();
  private readonly threadVcsContexts = new Map<string, VcsContext>();
  private readonly vcsSubscriptions = new Map<string, { threadIds: Set<string>; requestIds: Set<string> }>();
  private readonly requestCwds = new Map<string | number, string>();
  private nextRequestId = 1;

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

    websocket.on("open", () => this.resubscribeVcsStatus());
    websocket.on("error", () => undefined);
    websocket.on("message", (data) => this.handleMessage(data.toString()));
  }

  private async emitSnapshot(): Promise<void> {
    this.emit({ type: "snapshot", snapshot: await this.fetchSnapshot() });
  }

  private async fetchSnapshot(): Promise<T3Snapshot> {
    const normalized = normalizeT3Endpoint(this.endpoint);
    const response = await fetch(`${normalized.baseUrl}/api/orchestration/snapshot`, {
      headers: { authorization: `Bearer ${this.credential}` }
    });

    if (!response.ok) {
      throw new Error(`t3 snapshot request failed with ${response.status}: ${await response.text()}`);
    }

    const payload = (await response.json()) as { projects?: unknown[]; threads?: unknown[] };
    return this.mapSnapshot(payload);
  }

  private mapSnapshot(payload: { projects?: unknown[]; threads?: unknown[] }): T3Snapshot {
    const projects = (payload.projects ?? []).map((project) => this.mapProject(project as Record<string, unknown>));
    const threads = (payload.threads ?? []).map((thread) => this.mapThread(thread as Record<string, unknown>));
    const activeThreadIds = new Set(threads.map((thread) => thread.id));
    for (const threadId of this.threadCwds.keys()) {
      if (!activeThreadIds.has(threadId)) {
        this.untrackThreadVcs(threadId);
      }
    }
    return { projects, threads };
  }

  private mapProject(raw: Record<string, unknown>): T3Project {
    const project = mapT3Project(this.clientId, raw);
    if (project.workspaceRoot) {
      this.projectWorkspaceRoots.set(project.id, project.workspaceRoot);
    }
    return project;
  }

  private mapThread(raw: Record<string, unknown>): T3Thread {
    const projectId = typeof raw.projectId === "string" ? raw.projectId : undefined;
    const thread = mapT3Thread(this.clientId, raw, this.projectWorkspaceRoots.get(projectId ?? ""));
    this.trackThreadVcs(thread);
    return thread;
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
    if (this.handleVcsStatusMessage(message, event, kind)) {
      return;
    }
    if (!kind) {
      return;
    }

    switch (kind) {
      case "snapshot": {
        const snapshot = event.snapshot ?? (message.params as { projects?: unknown[]; threads?: unknown[] });
        this.emit({
          type: "snapshot",
          snapshot: this.mapSnapshot(snapshot)
        });
        break;
      }
      case "project-upserted":
      case "shell.project.upserted":
        this.emit({ type: "projectUpserted", project: this.mapProject((event.project ?? message.params) as Record<string, unknown>) });
        break;
      case "project-removed":
      case "shell.project.removed": {
        const params = (message.params ?? event) as { projectId?: string; id?: string };
        const projectId = params.projectId ?? params.id ?? "";
        this.projectWorkspaceRoots.delete(projectId);
        this.emit({ type: "projectRemoved", projectId });
        break;
      }
      case "thread-upserted":
      case "shell.thread.upserted":
        this.emit({ type: "threadUpserted", thread: this.mapThread((event.thread ?? message.params) as Record<string, unknown>) });
        break;
      case "thread-removed":
      case "shell.thread.removed": {
        const params = (message.params ?? event) as { threadId?: string; id?: string; payload?: { threadId?: string; id?: string } };
        const threadId = params.threadId ?? params.id ?? params.payload?.threadId ?? params.payload?.id ?? "";
        this.untrackThreadVcs(threadId);
        this.emit({ type: "threadRemoved", threadId });
        break;
      }
      case "thread.archived":
      case "thread.deleted":
      case "shell.thread.archived": {
        const params = (message.params ?? event) as { threadId?: string; id?: string; payload?: { threadId?: string; id?: string } };
        const threadId = params.threadId ?? params.id ?? params.payload?.threadId ?? params.payload?.id ?? "";
        this.untrackThreadVcs(threadId);
        this.emit({ type: "threadArchived", threadId });
        break;
      }
      case "vcs.context.updated": {
        const params = message.params as { threadId?: string; vcs?: never };
        if (params.threadId && params.vcs) {
          this.threadVcsContexts.set(params.threadId, params.vcs);
          this.emit({ type: "vcsContextUpdated", threadId: params.threadId, vcs: params.vcs });
        }
        break;
      }
    }
  }

  private trackThreadVcs(thread: T3Thread): void {
    if (thread.vcs) {
      this.threadVcsContexts.set(thread.id, thread.vcs);
    }
    const cwd = thread.vcs?.cwd;
    if (!cwd) {
      this.untrackThreadVcs(thread.id);
      return;
    }

    const previousCwd = this.threadCwds.get(thread.id);
    if (previousCwd === cwd) {
      this.vcsSubscriptions.get(cwd)?.threadIds.add(thread.id);
      return;
    }
    if (previousCwd) {
      this.removeThreadFromVcsSubscription(thread.id, previousCwd);
    }

    this.threadCwds.set(thread.id, cwd);
    let subscription = this.vcsSubscriptions.get(cwd);
    if (!subscription) {
      subscription = { threadIds: new Set(), requestIds: new Set() };
      this.vcsSubscriptions.set(cwd, subscription);
      this.subscribeToVcsStatus(cwd, subscription);
    }
    subscription.threadIds.add(thread.id);
  }

  private untrackThreadVcs(threadId: string): void {
    const cwd = this.threadCwds.get(threadId);
    this.threadCwds.delete(threadId);
    this.threadVcsContexts.delete(threadId);
    if (cwd) {
      this.removeThreadFromVcsSubscription(threadId, cwd);
    }
  }

  private removeThreadFromVcsSubscription(threadId: string, cwd: string): void {
    const subscription = this.vcsSubscriptions.get(cwd);
    if (!subscription) {
      return;
    }
    subscription.threadIds.delete(threadId);
    if (subscription.threadIds.size === 0) {
      this.unsubscribeFromVcsStatus(cwd, subscription);
      this.vcsSubscriptions.delete(cwd);
    }
  }

  private subscribeToVcsStatus(cwd: string, subscription: { requestIds: Set<string> }): void {
    const subscribeId = this.sendVcsRequest("vcs.subscribeStatus", cwd);
    const refreshId = this.sendVcsRequest("vcs.refreshStatus", cwd);
    if (subscribeId) {
      subscription.requestIds.add(subscribeId);
    }
    if (refreshId) {
      subscription.requestIds.add(refreshId);
    }
  }

  private resubscribeVcsStatus(): void {
    for (const [cwd, subscription] of this.vcsSubscriptions) {
      for (const requestId of subscription.requestIds) {
        this.requestCwds.delete(requestId);
      }
      subscription.requestIds.clear();
      this.subscribeToVcsStatus(cwd, subscription);
    }
  }

  private unsubscribeFromVcsStatus(cwd: string, subscription: { requestIds: Set<string> }): void {
    for (const requestId of subscription.requestIds) {
      this.requestCwds.delete(requestId);
    }
    this.sendVcsRequest("vcs.unsubscribeStatus", cwd, false);
  }

  private sendVcsRequest(method: string, cwd: string, track = true): string | undefined {
    if (!this.websocket || this.websocket.readyState !== WebSocket.OPEN) {
      return undefined;
    }
    const id = `codex-monitor:${this.nextRequestId++}`;
    try {
      this.websocket.send(JSON.stringify({ id, method, params: { cwd } }));
      if (track) {
        this.requestCwds.set(id, cwd);
      }
      return id;
    } catch {
      return undefined;
    }
  }

  private handleVcsStatusMessage(message: JsonRpcMessage, event: Record<string, unknown>, kind: string | undefined): boolean {
    const rawStatus =
      extractVcsStatusPayload(message.result) ??
      extractVcsStatusPayload(event.status) ??
      extractVcsStatusPayload(event.payload) ??
      extractVcsStatusPayload(event);
    if (!rawStatus) {
      return false;
    }

    const cwd = extractVcsCwd(event) ?? (message.id !== undefined ? this.requestCwds.get(message.id) : undefined);
    if (!cwd && !isVcsStatusKind(kind)) {
      return false;
    }
    const targetCwd = cwd ?? firstCwd(this.vcsSubscriptions);
    if (!targetCwd) {
      return false;
    }

    this.updateVcsStatus(targetCwd, rawStatus);
    return true;
  }

  private updateVcsStatus(cwd: string, rawStatus: Record<string, unknown>): void {
    const subscription = this.vcsSubscriptions.get(cwd);
    if (!subscription) {
      return;
    }

    for (const threadId of subscription.threadIds) {
      const base = this.threadVcsContexts.get(threadId);
      const next = mapT3VcsStatus(base, rawStatus);
      if (!next || shallowEqual(base, next)) {
        continue;
      }
      this.threadVcsContexts.set(threadId, next);
      this.emit({ type: "vcsContextUpdated", threadId, vcs: next });
    }
  }

  private emit(event: T3AdapterEvent): void {
    for (const handler of this.handlers) {
      handler(event);
    }
  }
}

function extractVcsStatusPayload(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (record.local || record.remote || record.refName || record.branch || record.pr) {
    return record;
  }
  if (record.type === "snapshot" && record.remote) {
    return record;
  }
  if ((record.type === "localUpdated" || record.type === "remoteUpdated") && (record.local || record.remote)) {
    return record;
  }
  return undefined;
}

function extractVcsCwd(record: Record<string, unknown>): string | undefined {
  const cwd = record.cwd;
  if (typeof cwd === "string" && cwd.trim()) {
    return cwd.trim();
  }
  const input = record.input;
  if (input && typeof input === "object" && typeof (input as { cwd?: unknown }).cwd === "string") {
    return (input as { cwd: string }).cwd.trim();
  }
  const payload = record.payload;
  if (payload && typeof payload === "object" && typeof (payload as { cwd?: unknown }).cwd === "string") {
    return (payload as { cwd: string }).cwd.trim();
  }
  return undefined;
}

function isVcsStatusKind(kind: string | undefined): boolean {
  return kind === "vcs.status.updated" || kind === "vcs.status" || kind === "vcs.subscribeStatus" || kind === "vcs.refreshStatus";
}

function firstCwd(subscriptions: Map<string, unknown>): string | undefined {
  return subscriptions.keys().next().value;
}

function shallowEqual(left: VcsContext | undefined, right: VcsContext): boolean {
  if (!left) {
    return false;
  }
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (left[key as keyof VcsContext] !== right[key as keyof VcsContext]) {
      return false;
    }
  }
  return true;
}
