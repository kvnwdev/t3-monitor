import {
  applyMonitorEvent,
  archiveKey,
  createEmptyMonitorState,
  type DisplayPreferences,
  type MonitorClient,
  type MonitorEvent,
  type MonitorProject,
  type MonitorSnapshot,
  type MonitorState,
  type MonitorThread
} from "@codex-monitor/shared";

type Subscriber = (event: MonitorEvent) => void;

export class MonitorHub {
  private state: MonitorState = createEmptyMonitorState();
  private subscribers = new Set<Subscriber>();

  snapshot(): MonitorSnapshot {
    const { archivedThreadIds: _archivedThreadIds, ...snapshot } = this.state;
    return {
      ...snapshot,
      threads: snapshot.threads.filter((thread) => this.state.archivedThreadIds[archiveKey(thread.clientId, thread.id)] === undefined)
    };
  }

  subscribe(subscriber: Subscriber): () => void {
    this.subscribers.add(subscriber);
    return () => this.subscribers.delete(subscriber);
  }

  hydrate(snapshot: Omit<MonitorSnapshot, "sequence">): void {
    this.state = {
      ...this.state,
      ...snapshot,
      sequence: this.state.sequence
    };
  }

  upsertClient(client: MonitorClient): void {
    this.publish({ type: "clientUpserted", sequence: this.nextSequence(), client });
  }

  removeClient(clientId: string): void {
    this.publish({ type: "clientRemoved", sequence: this.nextSequence(), clientId });
  }

  upsertProject(project: MonitorProject): void {
    this.publish({ type: "projectUpserted", sequence: this.nextSequence(), project });
  }

  removeProject(clientId: string, projectId: string): void {
    this.publish({ type: "projectRemoved", sequence: this.nextSequence(), clientId, projectId });
  }

  upsertThread(thread: MonitorThread): void {
    this.publish({ type: "threadUpserted", sequence: this.nextSequence(), thread });
  }

  removeThread(clientId: string, threadId: string): void {
    this.publish({ type: "threadRemoved", sequence: this.nextSequence(), clientId, threadId });
  }

  archiveThread(clientId: string, threadId: string): void {
    if (this.state.archivedThreadIds[archiveKey(clientId, threadId)] !== undefined) {
      return;
    }
    this.publish({ type: "threadArchived", sequence: this.nextSequence(), clientId, threadId });
    setTimeout(() => {
      if (this.state.archivedThreadIds[archiveKey(clientId, threadId)] !== undefined) {
        this.removeThread(clientId, threadId);
      }
    }, this.state.preferences.archivedFadeMs);
  }

  updateVcsContext(clientId: string, threadId: string, vcs: NonNullable<MonitorThread["vcs"]>): void {
    this.publish({ type: "vcsContextUpdated", sequence: this.nextSequence(), clientId, threadId, vcs });
  }

  updatePreferences(preferences: DisplayPreferences): void {
    this.publish({ type: "preferencesUpdated", sequence: this.nextSequence(), preferences });
  }

  private nextSequence(): number {
    return this.state.sequence + 1;
  }

  private publish(event: MonitorEvent): void {
    this.state = applyMonitorEvent(this.state, event);
    for (const subscriber of this.subscribers) {
      subscriber(event);
    }
  }
}
