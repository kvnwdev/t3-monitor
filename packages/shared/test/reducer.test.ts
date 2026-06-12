import { describe, expect, it } from "vitest";
import { applyMonitorEvent, createEmptyMonitorState, pruneArchivedThreads, selectVisibleTiles } from "../src";

describe("monitor reducer", () => {
  it("removes disconnected clients from visible tiles", () => {
    const state = {
      ...createEmptyMonitorState(),
      clients: [{ id: "c1", label: "Mini", endpoint: "http://mini.local", connectionStatus: "offline" as const }],
      projects: [{ id: "p1", clientId: "c1", title: "Project" }],
      threads: [
        {
          id: "t1",
          clientId: "c1",
          projectId: "p1",
          title: "Thread",
          archived: false,
          signals: { hasPendingApprovals: false, hasPendingUserInput: false, hasActionableProposedPlan: false }
        }
      ]
    };

    expect(selectVisibleTiles(state)).toEqual([]);
  });

  it("keeps archived threads only during fade window", () => {
    const state = {
      ...createEmptyMonitorState(),
      clients: [{ id: "c1", label: "Mini", endpoint: "http://mini.local", connectionStatus: "connected" as const }],
      projects: [{ id: "p1", clientId: "c1", title: "Project" }],
      threads: [
        {
          id: "t1",
          clientId: "c1",
          projectId: "p1",
          title: "Thread",
          archived: true,
          signals: { hasPendingApprovals: false, hasPendingUserInput: false, hasActionableProposedPlan: false }
        }
      ]
    };

    const archived = applyMonitorEvent(state, { type: "threadArchived", sequence: 1, clientId: "c1", threadId: "t1" }, 1000);
    expect(selectVisibleTiles(archived)).toHaveLength(1);
    expect(pruneArchivedThreads(archived, 4000).threads).toEqual([]);
  });

  it("uses persisted project group titles for visible tiles", () => {
    const state = {
      ...createEmptyMonitorState(),
      clients: [{ id: "c1", label: "Mini", endpoint: "http://mini.local", connectionStatus: "connected" as const }],
      projects: [{ id: "p1", clientId: "c1", title: "Project Remote", groupTitle: "Project" }],
      threads: [
        {
          id: "t1",
          clientId: "c1",
          projectId: "p1",
          title: "Thread",
          archived: false,
          signals: { hasPendingApprovals: false, hasPendingUserInput: false, hasActionableProposedPlan: false }
        }
      ]
    };

    expect(selectVisibleTiles(state)[0]?.groupTitle).toBe("Project");
  });
});
