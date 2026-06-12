import type { MonitorClient, MonitorEvent, MonitorProject, MonitorSnapshot, MonitorThread, MonitorTile } from "./contracts";
import { normalizeThreadStatus, statusRank } from "./status";

export type MonitorState = MonitorSnapshot & {
  archivedThreadIds: Record<string, number>;
};

export function createEmptyMonitorState(): MonitorState {
  return {
    sequence: 0,
    clients: [],
    projects: [],
    threads: [],
    preferences: {
      density: "comfortable",
      showVcsContext: true,
      archivedFadeMs: 2200
    },
    archivedThreadIds: {}
  };
}

export function applyMonitorEvent(state: MonitorState, event: MonitorEvent, now = Date.now()): MonitorState {
  if (event.sequence < state.sequence && event.type !== "snapshot") {
    return state;
  }

  switch (event.type) {
    case "snapshot":
      return {
        ...event.snapshot,
        archivedThreadIds: {}
      };
    case "clientUpserted":
      return { ...state, sequence: event.sequence, clients: upsertById(state.clients, event.client) };
    case "clientRemoved":
      return {
        ...state,
        sequence: event.sequence,
        clients: state.clients.filter((client) => client.id !== event.clientId),
        projects: state.projects.filter((project) => project.clientId !== event.clientId),
        threads: state.threads.filter((thread) => thread.clientId !== event.clientId)
      };
    case "projectUpserted":
      return { ...state, sequence: event.sequence, projects: upsertProject(state.projects, event.project) };
    case "projectRemoved":
      return {
        ...state,
        sequence: event.sequence,
        projects: state.projects.filter((project) => !(project.clientId === event.clientId && project.id === event.projectId)),
        threads: state.threads.filter((thread) => !(thread.clientId === event.clientId && thread.projectId === event.projectId))
      };
    case "threadUpserted":
      return {
        ...state,
        sequence: event.sequence,
        threads: upsertThread(state.threads, event.thread),
        archivedThreadIds: withoutKey(state.archivedThreadIds, archiveKey(event.thread.clientId, event.thread.id))
      };
    case "threadRemoved":
      return {
        ...state,
        sequence: event.sequence,
        threads: state.threads.filter((thread) => !(thread.clientId === event.clientId && thread.id === event.threadId)),
        archivedThreadIds: withoutKey(state.archivedThreadIds, archiveKey(event.clientId, event.threadId))
      };
    case "threadArchived":
      return {
        ...state,
        sequence: event.sequence,
        archivedThreadIds: { ...state.archivedThreadIds, [archiveKey(event.clientId, event.threadId)]: now }
      };
    case "vcsContextUpdated":
      return {
        ...state,
        sequence: event.sequence,
        threads: state.threads.map((thread) =>
          thread.clientId === event.clientId && thread.id === event.threadId ? { ...thread, vcs: event.vcs } : thread
        )
      };
    case "preferencesUpdated":
      return { ...state, sequence: event.sequence, preferences: event.preferences };
  }
}

export function pruneArchivedThreads(state: MonitorState, now = Date.now()): MonitorState {
  const keepArchived: Record<string, number> = {};
  const expiredIds = new Set<string>();

  for (const [threadKey, archivedAt] of Object.entries(state.archivedThreadIds)) {
    if (now - archivedAt >= state.preferences.archivedFadeMs) {
      expiredIds.add(threadKey);
    } else {
      keepArchived[threadKey] = archivedAt;
    }
  }

  if (expiredIds.size === 0) {
    return state;
  }

  return {
    ...state,
    archivedThreadIds: keepArchived,
    threads: state.threads.filter((thread) => !expiredIds.has(archiveKey(thread.clientId, thread.id)))
  };
}

export function selectVisibleTiles(state: MonitorState): MonitorTile[] {
  const connectedClientIds = new Set(
    state.clients.filter((client) => client.connectionStatus === "connected").map((client) => client.id)
  );
  const clientsById = new Map(state.clients.map((client) => [client.id, client]));
  const projectsByKey = new Map(state.projects.map((project) => [`${project.clientId}:${project.id}`, project]));

  return state.threads
    .filter((thread) => connectedClientIds.has(thread.clientId))
    .filter((thread) => !thread.archived || state.archivedThreadIds[archiveKey(thread.clientId, thread.id)] !== undefined)
    .map((thread) => {
      const client = clientsById.get(thread.clientId);
      const project = projectsByKey.get(`${thread.clientId}:${thread.projectId}`);
      const status = normalizeThreadStatus(thread);

      return {
        threadId: thread.id,
        clientId: thread.clientId,
        projectId: thread.projectId,
        status,
        title: thread.title,
        clientLabel: client?.label ?? "Unknown client",
        projectTitle: project?.title ?? "Unknown project",
        groupTitle: project?.groupTitle,
        vcs: state.preferences.showVcsContext ? thread.vcs : undefined,
        archived: thread.archived,
        fadingOut: state.archivedThreadIds[archiveKey(thread.clientId, thread.id)] !== undefined,
        updatedAt: thread.updatedAt
      };
    })
    .sort((left, right) => statusRank[left.status] - statusRank[right.status] || left.title.localeCompare(right.title));
}

export function archiveKey(clientId: string, threadId: string): string {
  return `${clientId}:${threadId}`;
}

function upsertById<T extends { id: string }>(items: T[], next: T): T[] {
  const existingIndex = items.findIndex((item) => item.id === next.id);
  if (existingIndex === -1) {
    return [...items, next];
  }
  return items.map((item, index) => (index === existingIndex ? next : item));
}

function upsertProject(items: MonitorProject[], next: MonitorProject): MonitorProject[] {
  const existingIndex = items.findIndex((item) => item.clientId === next.clientId && item.id === next.id);
  if (existingIndex === -1) {
    return [...items, next];
  }
  return items.map((item, index) =>
    index === existingIndex
      ? {
          ...next,
          groupTitle: next.groupTitle ?? item.groupTitle
        }
      : item
  );
}

function upsertThread(items: MonitorThread[], next: MonitorThread): MonitorThread[] {
  const existingIndex = items.findIndex((item) => item.clientId === next.clientId && item.id === next.id);
  if (existingIndex === -1) {
    return [...items, next];
  }
  return items.map((item, index) => (index === existingIndex ? next : item));
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}
