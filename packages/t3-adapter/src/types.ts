import type { MonitorProject, MonitorThread, VcsContext } from "@codex-monitor/shared";

export type T3Endpoint = {
  baseUrl: string;
  websocketUrl: string;
};

export type T3PairingResult = {
  credential: string;
  clientLabel?: string;
};

export type T3Descriptor = {
  environmentId: string;
  label: string;
};

export type T3Project = MonitorProject & {
  workspaceRoot?: string;
};
export type T3Thread = MonitorThread;

export type T3Snapshot = {
  projects: T3Project[];
  threads: T3Thread[];
};

export type T3AdapterEvent =
  | { type: "connected" }
  | { type: "disconnected"; error?: string }
  | { type: "snapshot"; snapshot: T3Snapshot }
  | { type: "projectUpserted"; project: T3Project }
  | { type: "projectRemoved"; projectId: string }
  | { type: "threadUpserted"; thread: T3Thread }
  | { type: "threadRemoved"; threadId: string }
  | { type: "threadArchived"; threadId: string }
  | { type: "vcsContextUpdated"; threadId: string; vcs: VcsContext };

export type T3Connection = {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  listProjects(): Promise<T3Project[]>;
  onEvent(handler: (event: T3AdapterEvent) => void): () => void;
};

export type T3Adapter = {
  normalizeEndpoint(endpoint: string): T3Endpoint;
  getDescriptor(endpoint: string): Promise<T3Descriptor>;
  pair(endpoint: string, pairingCode: string): Promise<T3PairingResult>;
  connect(options: { clientId: string; endpoint: string; credential: string }): T3Connection;
};
