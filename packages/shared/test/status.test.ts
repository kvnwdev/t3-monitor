import { describe, expect, it } from "vitest";
import type { MonitorThread } from "../src";
import { normalizeThreadStatus } from "../src";

const baseThread: MonitorThread = {
  id: "thread-1",
  clientId: "client-1",
  projectId: "project-1",
  title: "Implement feature",
  archived: false,
  signals: {
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false
  }
};

describe("normalizeThreadStatus", () => {
  it("prioritizes waiting over active work", () => {
    expect(
      normalizeThreadStatus({
        ...baseThread,
        session: { id: "session-1", status: "running" },
        signals: { ...baseThread.signals, hasPendingApprovals: true }
      })
    ).toBe("waiting");
  });

  it("classifies running sessions as working", () => {
    expect(normalizeThreadStatus({ ...baseThread, session: { id: "session-1", status: "running" } })).toBe("working");
  });

  it("classifies errors before completed", () => {
    expect(
      normalizeThreadStatus({
        ...baseThread,
        session: { id: "session-1", status: "error" },
        latestTurn: { id: "turn-1", state: "completed" }
      })
    ).toBe("error");
  });

  it("classifies completed latest turn", () => {
    expect(normalizeThreadStatus({ ...baseThread, latestTurn: { id: "turn-1", state: "completed" } })).toBe("completed");
  });

  it("falls back to idle", () => {
    expect(normalizeThreadStatus(baseThread)).toBe("idle");
  });
});
