import type { T3Adapter, T3AdapterEvent, T3Connection, T3PairingResult, T3Project, T3Snapshot } from "./types";
import { normalizeT3Endpoint } from "./endpoint";

export class FakeT3Adapter implements T3Adapter {
  private readonly snapshots = new Map<string, T3Snapshot>();
  private readonly connections = new Map<string, FakeT3Connection>();

  normalizeEndpoint = normalizeT3Endpoint;

  async getDescriptor(_endpoint: string) {
    return {
      environmentId: "fake-t3-environment",
      label: "Fake t3"
    };
  }

  setSnapshot(clientId: string, snapshot: T3Snapshot): void {
    this.snapshots.set(clientId, snapshot);
  }

  emit(clientId: string, event: T3AdapterEvent): void {
    this.connections.get(clientId)?.emit(event);
  }

  async pair(_endpoint: string, pairingCode: string): Promise<T3PairingResult> {
    return {
      credential: `fake:${pairingCode}`,
      clientLabel: "Fake t3"
    };
  }

  connect(options: { clientId: string; endpoint: string; credential: string }): T3Connection {
    const connection = new FakeT3Connection(options.clientId, this.snapshots.get(options.clientId) ?? { projects: [], threads: [] });
    this.connections.set(options.clientId, connection);
    return connection;
  }
}

class FakeT3Connection implements T3Connection {
  private readonly handlers = new Set<(event: T3AdapterEvent) => void>();

  constructor(
    private readonly clientId: string,
    private readonly snapshot: T3Snapshot
  ) {}

  async connect(): Promise<void> {
    this.emit({ type: "connected" });
    this.emit({ type: "snapshot", snapshot: this.snapshot });
  }

  async disconnect(): Promise<void> {
    this.emit({ type: "disconnected" });
  }

  async listProjects(): Promise<T3Project[]> {
    return this.snapshot.projects.filter((project) => project.clientId === this.clientId);
  }

  onEvent(handler: (event: T3AdapterEvent) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit(event: T3AdapterEvent): void {
    for (const handler of this.handlers) {
      handler(event);
    }
  }
}
