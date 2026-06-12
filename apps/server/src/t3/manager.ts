import type { T3Adapter, T3AdapterEvent, T3Connection } from "@codex-monitor/t3-adapter";
import type { MonitorClient, MonitorProject, MonitorThread } from "@codex-monitor/shared";
import { decryptCredential } from "../security/encryption";
import type { MonitorHub } from "../monitor/hub";
import { MonitorStore, toMonitorClient, type StoredClient } from "../store";

export class T3ConnectionManager {
  private readonly connections = new Map<string, T3Connection>();
  private readonly connectionStates = new Map<string, MonitorClient["connectionStatus"]>();

  constructor(
    private readonly adapter: T3Adapter,
    private readonly store: MonitorStore,
    private readonly hub: MonitorHub,
    private readonly secret: string | undefined
  ) {}

  hydrateFromStore(): void {
    const clients = this.store.listClients();
    const projects = this.store.listWatchedProjects();
    this.hub.hydrate({
      clients: clients.map((client) => toMonitorClient(client, this.connectionStates.get(client.id) ?? "offline")),
      projects,
      threads: [],
      preferences: this.store.getPreferences()
    });

    for (const client of clients) {
      void this.connectStoredClient(client);
    }
  }

  async connectStoredClient(client: StoredClient): Promise<void> {
    if (!this.secret || !client.encryptedCredential) {
      this.setClientStatus(client, "offline");
      return;
    }

    this.setClientStatus(client, "connecting");
    let credential: string;
    try {
      credential = decryptCredential(this.secret, client.encryptedCredential);
    } catch {
      this.setClientStatus(client, "error", "Credential could not be decrypted. Re-pair this client.");
      return;
    }

    const connection = this.adapter.connect({ clientId: client.id, endpoint: client.endpoint, credential });
    this.connections.set(client.id, connection);
    connection.onEvent((event) => this.handleEvent(client, event));

    try {
      await connection.connect();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Connection failed";
      this.setClientStatus(client, "error", message);
    }
  }

  async reconnectClient(clientId: string): Promise<void> {
    await this.connections.get(clientId)?.disconnect();
    this.connections.delete(clientId);
    const client = this.store.getClient(clientId);
    if (client) {
      await this.connectStoredClient(client);
    }
  }

  async reconnectAll(): Promise<void> {
    const clients = this.store.listClients();
    await Promise.all(clients.map((client) => this.reconnectClient(client.id)));
  }

  async removeClient(clientId: string): Promise<void> {
    await this.connections.get(clientId)?.disconnect();
    this.connections.delete(clientId);
    this.connectionStates.delete(clientId);
    this.hub.removeClient(clientId);
  }

  async listProjects(clientId: string): Promise<MonitorProject[]> {
    let connection = this.connections.get(clientId);
    if (!connection) {
      await this.reconnectClient(clientId);
      connection = this.connections.get(clientId);
    }
    if (!connection) {
      return [];
    }
    return connection.listProjects();
  }

  private handleEvent(client: StoredClient, event: T3AdapterEvent): void {
    switch (event.type) {
      case "connected":
        this.setClientStatus(client, "connected");
        break;
      case "disconnected":
        this.setClientStatus(client, "offline", event.error);
        break;
      case "snapshot":
        for (const project of event.snapshot.projects) {
          this.hub.upsertProject(project);
        }
        this.reconcileSnapshotThreads(client.id, event.snapshot.threads);
        break;
      case "projectUpserted":
        this.hub.upsertProject(event.project);
        break;
      case "projectRemoved":
        this.hub.removeProject(client.id, event.projectId);
        break;
      case "threadUpserted":
        if (this.store.isWatched(event.thread.clientId, event.thread.projectId)) {
          if (event.thread.archived) {
            this.hub.archiveThread(event.thread.clientId, event.thread.id);
          } else {
            this.hub.upsertThread(event.thread);
          }
        }
        break;
      case "threadRemoved":
        this.hub.removeThread(client.id, event.threadId);
        break;
      case "threadArchived":
        this.hub.archiveThread(client.id, event.threadId);
        break;
      case "vcsContextUpdated":
        this.hub.updateVcsContext(client.id, event.threadId, event.vcs);
        break;
    }
  }

  private setClientStatus(client: StoredClient, connectionStatus: MonitorClient["connectionStatus"], lastError?: string): void {
    this.connectionStates.set(client.id, connectionStatus);
    this.hub.upsertClient({ ...toMonitorClient(client, connectionStatus), lastError });
  }

  private reconcileSnapshotThreads(clientId: string, threads: MonitorThread[]): void {
    const watchedProjectIds = new Set(this.store.listWatchedProjects().filter((project) => project.clientId === clientId).map((project) => project.id));
    const incomingWatchedThreads = threads.filter((thread) => thread.clientId === clientId && watchedProjectIds.has(thread.projectId));
    const incomingThreadsById = new Map(incomingWatchedThreads.map((thread) => [thread.id, thread]));

    for (const currentThread of this.hub.snapshot().threads) {
      if (currentThread.clientId !== clientId || !watchedProjectIds.has(currentThread.projectId)) {
        continue;
      }

      const incomingThread = incomingThreadsById.get(currentThread.id);
      if (!incomingThread || incomingThread.archived) {
        this.hub.archiveThread(clientId, currentThread.id);
      }
    }

    for (const thread of incomingWatchedThreads) {
      if (thread.archived) {
        this.hub.archiveThread(clientId, thread.id);
      } else {
        this.hub.upsertThread(thread);
      }
    }
  }
}
