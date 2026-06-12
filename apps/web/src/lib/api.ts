import {
  configStatusSchema,
  displayPreferencesSchema,
  setupSnapshotSchema,
  type ConfigStatus,
  type DisplayPreferences,
  type MonitorClient,
  type MonitorProject,
  type SetupSnapshot,
  type UserSession
} from "@codex-monitor/shared";

export async function getSetupSnapshot(): Promise<SetupSnapshot> {
  const response = await fetch("/api/setup", { credentials: "include" });
  if (!response.ok) {
    throw new Error(await responseErrorMessage(response, "Failed to load setup"));
  }
  return setupSnapshotSchema.parse(await response.json());
}

export async function getConfigStatus(): Promise<ConfigStatus> {
  const response = await fetch("/api/config/status", { credentials: "include" });
  return configStatusSchema.parse(await response.json());
}

export async function getSession(): Promise<UserSession> {
  const response = await fetch("/api/session", { credentials: "include" });
  if (response.status === 401) {
    return { authenticated: false };
  }
  if (!response.ok) {
    return { authenticated: false };
  }
  return (await response.json()) as UserSession;
}

export async function listClients(): Promise<MonitorClient[]> {
  const response = await fetch("/api/clients", { credentials: "include" });
  if (!response.ok) {
    return [];
  }
  const payload = (await response.json()) as { clients: MonitorClient[] };
  return payload.clients;
}

export async function createClient(input: { label: string; endpoint: string }): Promise<MonitorClient> {
  const response = await fetch("/api/clients", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    throw new Error(await responseErrorMessage(response, "Failed to create client"));
  }
  const payload = (await response.json()) as { client: MonitorClient };
  return payload.client;
}

export async function deleteClient(clientId: string): Promise<void> {
  const response = await fetch(`/api/clients/${clientId}`, {
    method: "DELETE",
    credentials: "include"
  });
  if (!response.ok) {
    throw new Error(await responseErrorMessage(response, "Failed to remove client"));
  }
}

export async function pairClient(clientId: string, pairingCode: string): Promise<MonitorClient | undefined> {
  const response = await fetch(`/api/clients/${clientId}/pair`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pairingCode })
  });
  if (!response.ok) {
    throw new Error(await responseErrorMessage(response, "Failed to pair client"));
  }
  const payload = (await response.json()) as { client?: MonitorClient };
  return payload.client;
}

export async function listProjects(clientId: string): Promise<MonitorProject[]> {
  const response = await fetch(`/api/clients/${clientId}/projects`, { credentials: "include" });
  if (!response.ok) {
    return [];
  }
  const payload = (await response.json()) as { projects: MonitorProject[] };
  return payload.projects;
}

export async function listWatches(): Promise<MonitorProject[]> {
  const response = await fetch("/api/watches", { credentials: "include" });
  if (!response.ok) {
    return [];
  }
  const payload = (await response.json()) as { watches: MonitorProject[] };
  return payload.watches;
}

export async function replaceWatches(watches: MonitorProject[]): Promise<MonitorProject[]> {
  const response = await fetch("/api/watches", {
    method: "PUT",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ watches })
  });
  if (!response.ok) {
    throw new Error(await responseErrorMessage(response, "Failed to save watched projects"));
  }
  const payload = (await response.json()) as { watches: MonitorProject[] };
  return payload.watches;
}

export async function getPreferences(): Promise<DisplayPreferences> {
  const response = await fetch("/api/preferences", { credentials: "include" });
  if (!response.ok) {
    return displayPreferencesSchema.parse({});
  }
  const payload = (await response.json()) as { preferences: DisplayPreferences };
  return displayPreferencesSchema.parse(payload.preferences);
}

export async function updatePreferences(preferences: DisplayPreferences): Promise<DisplayPreferences> {
  const response = await fetch("/api/preferences", {
    method: "PUT",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(preferences)
  });
  if (!response.ok) {
    throw new Error(await responseErrorMessage(response, "Failed to update preferences"));
  }
  const payload = (await response.json()) as { preferences: DisplayPreferences };
  return displayPreferencesSchema.parse(payload.preferences);
}

async function responseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string; message?: string };
    if (payload.error === "unauthorized") {
      return "Sign in before changing setup.";
    }
    if (payload.error === "setup_required") {
      return "Finish required configuration and restart before changing setup.";
    }
    if (payload.message || payload.error) {
      return `${fallback}: ${payload.message ?? payload.error}`;
    }
  } catch {
    // Fall through to status-based message.
  }
  return `${fallback} (${response.status})`;
}
