import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { displayPreferencesSchema, type DisplayPreferences, type MonitorClient, type MonitorProject } from "@codex-monitor/shared";
import type { AppDb } from "./db";
import { displayPreferences, t3Clients, t3Credentials, watchedProjects } from "./db";

export type StoredClient = {
  id: string;
  remoteEnvironmentId?: string;
  label: string;
  endpoint: string;
  encryptedCredential?: string;
};

export class MonitorStore {
  constructor(private readonly db: AppDb) {}

  listClients(): StoredClient[] {
    const rows = this.db
      .select({
        id: t3Clients.id,
        remoteEnvironmentId: t3Clients.remoteEnvironmentId,
        label: t3Clients.label,
        endpoint: t3Clients.endpoint,
        encryptedCredential: t3Credentials.encryptedCredential
      })
      .from(t3Clients)
      .leftJoin(t3Credentials, eq(t3Clients.id, t3Credentials.clientId))
      .all();

    return rows.map((row) => {
      const client: StoredClient = {
        id: row.id,
        label: row.label,
        endpoint: row.endpoint
      };
      if (row.remoteEnvironmentId) {
        client.remoteEnvironmentId = row.remoteEnvironmentId;
      }
      if (row.encryptedCredential) {
        client.encryptedCredential = row.encryptedCredential;
      }
      return client;
    });
  }

  getClient(id: string): StoredClient | undefined {
    return this.listClients().find((client) => client.id === id);
  }

  findClientByEndpoint(endpoint: string): StoredClient | undefined {
    return this.listClients().find((client) => client.endpoint === endpoint);
  }

  findClientByRemoteEnvironmentId(remoteEnvironmentId: string | undefined): StoredClient | undefined {
    if (!remoteEnvironmentId) {
      return undefined;
    }
    return this.listClients().find((client) => client.remoteEnvironmentId === remoteEnvironmentId);
  }

  createClient(input: { label: string; endpoint: string; remoteEnvironmentId?: string }): StoredClient {
    const now = new Date().toISOString();
    const client = {
      id: randomUUID(),
      remoteEnvironmentId: input.remoteEnvironmentId,
      label: input.label.trim(),
      endpoint: input.endpoint.trim(),
      createdAt: now,
      updatedAt: now
    };

    this.db.insert(t3Clients).values(client).run();
    return {
      id: client.id,
      ...(client.remoteEnvironmentId ? { remoteEnvironmentId: client.remoteEnvironmentId } : {}),
      label: client.label,
      endpoint: client.endpoint
    };
  }

  updateClient(id: string, input: Partial<{ label: string; endpoint: string; remoteEnvironmentId: string }>): void {
    this.db
      .update(t3Clients)
      .set({
        ...input,
        updatedAt: new Date().toISOString()
      })
      .where(eq(t3Clients.id, id))
      .run();
  }

  deleteClient(id: string): void {
    this.db.delete(t3Clients).where(eq(t3Clients.id, id)).run();
  }

  storeCredential(clientId: string, encryptedCredential: string): void {
    const now = new Date().toISOString();
    this.db
      .insert(t3Credentials)
      .values({ clientId, encryptedCredential, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: t3Credentials.clientId,
        set: { encryptedCredential, updatedAt: now }
      })
      .run();
  }

  listWatchedProjects(): MonitorProject[] {
    return this.db
      .select()
      .from(watchedProjects)
      .all()
      .map((watch) => ({
        id: watch.projectId,
        clientId: watch.clientId,
        title: watch.projectTitle,
        ...(watch.groupTitle ? { groupTitle: watch.groupTitle } : {})
      }));
  }

  replaceWatchedProjects(projects: MonitorProject[]): void {
    const now = new Date().toISOString();
    this.db.transaction((tx) => {
      tx.delete(watchedProjects).run();
      for (const project of projects) {
        tx
          .insert(watchedProjects)
          .values({
            clientId: project.clientId,
            projectId: project.id,
            projectTitle: project.title,
            groupTitle: project.groupTitle?.trim() || null,
            createdAt: now
          })
          .run();
      }
    });
  }

  isWatched(clientId: string, projectId: string): boolean {
    const row = this.db
      .select({ projectId: watchedProjects.projectId })
      .from(watchedProjects)
      .where(and(eq(watchedProjects.clientId, clientId), eq(watchedProjects.projectId, projectId)))
      .get();
    return Boolean(row);
  }

  getPreferences(): DisplayPreferences {
    const row = this.db.select().from(displayPreferences).where(eq(displayPreferences.id, "default")).get();
    if (!row) {
      return displayPreferencesSchema.parse({});
    }

    return displayPreferencesSchema.parse({
      density: row.density,
      showVcsContext: row.showVcsContext,
      archivedFadeMs: row.archivedFadeMs
    });
  }

  setPreferences(input: DisplayPreferences): DisplayPreferences {
    const preferences = displayPreferencesSchema.parse(input);
    const now = new Date().toISOString();
    this.db
      .insert(displayPreferences)
      .values({
        id: "default",
        density: preferences.density,
        showVcsContext: preferences.showVcsContext,
        archivedFadeMs: preferences.archivedFadeMs,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: displayPreferences.id,
        set: {
          density: preferences.density,
          showVcsContext: preferences.showVcsContext,
          archivedFadeMs: preferences.archivedFadeMs,
          updatedAt: now
        }
      })
      .run();
    return preferences;
  }
}

export function toMonitorClient(client: StoredClient, connectionStatus: MonitorClient["connectionStatus"] = "offline"): MonitorClient {
  return {
    id: client.id,
    label: client.label,
    endpoint: client.endpoint,
    connectionStatus
  };
}
