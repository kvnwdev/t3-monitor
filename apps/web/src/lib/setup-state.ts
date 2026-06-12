import { useMemo } from "react";
import useSWR from "swr";
import type { MonitorClient, MonitorProject, SetupClientProject, SetupSnapshot } from "@codex-monitor/shared";
import { getSetupSnapshot } from "./api";

export const setupSnapshotKey = "/api/setup";

export type SetupProjectRow = SetupClientProject & {
  key: string;
  clientLabel: string;
  watched: boolean;
  savedGroupTitle: string;
};

export function useSetupSnapshot() {
  const swr = useSWR(setupSnapshotKey, getSetupSnapshot, {
    keepPreviousData: true,
    revalidateOnFocus: false
  });

  const derived = useMemo(() => deriveSetupState(swr.data), [swr.data]);

  return {
    ...swr,
    ...derived
  };
}

export function deriveSetupState(snapshot: SetupSnapshot | undefined) {
  const clients = snapshot?.clients ?? [];
  const watchedProjects = snapshot?.watchedProjects ?? [];
  const discoveredProjects = snapshot?.discoveredProjects ?? [];
  const clientsById = new Map(clients.map((client) => [client.id, client]));
  const watchedByKey = new Map(watchedProjects.map((project) => [projectKey(project), project]));
  const selectedWatchKeys = new Set(watchedByKey.keys());
  const initialGroupTitles: Record<string, string> = {};

  for (const project of watchedProjects) {
    initialGroupTitles[projectKey(project)] = project.groupTitle ?? defaultGroupTitle(project.title);
  }

  const projectRows = discoveredProjects
    .map((project) => {
      const key = projectKey(project);
      const watchedProject = watchedByKey.get(key);
      return {
        ...project,
        key,
        clientLabel: clientsById.get(project.clientId)?.label ?? "Unknown client",
        watched: Boolean(watchedProject),
        savedGroupTitle: watchedProject?.groupTitle ?? defaultGroupTitle(project.title)
      };
    })
    .sort(compareProjectRows);

  return {
    clientsById,
    projectRows,
    selectedWatchKeys,
    initialGroupTitles
  };
}

export function projectKey(project: Pick<MonitorProject, "clientId" | "id">): string {
  return `${project.clientId}:${project.id}`;
}

export function defaultGroupTitle(title: string): string {
  return title.replace(/\s+\((remote|local|production runtime)\)$/i, "").trim() || title;
}

export function upsertClient(clients: MonitorClient[], next: MonitorClient): MonitorClient[] {
  const existingIndex = clients.findIndex((client) => client.id === next.id);
  if (existingIndex === -1) {
    return [...clients, next].sort((left, right) => left.label.localeCompare(right.label));
  }
  return clients.map((client, index) => (index === existingIndex ? next : client));
}

function compareProjectRows(left: SetupProjectRow, right: SetupProjectRow): number {
  return left.clientLabel.localeCompare(right.clientLabel) || left.title.localeCompare(right.title);
}
