import type { MonitorStatus, MonitorThread } from "./contracts";

export function normalizeThreadStatus(thread: MonitorThread): MonitorStatus {
  if (
    thread.signals.hasPendingApprovals ||
    thread.signals.hasPendingUserInput ||
    thread.signals.hasActionableProposedPlan
  ) {
    return "waiting";
  }

  if (thread.session?.status === "starting" || thread.session?.status === "running" || thread.latestTurn?.state === "running") {
    return "working";
  }

  if (thread.session?.status === "error" || thread.latestTurn?.state === "error") {
    return "error";
  }

  if (thread.latestTurn?.state === "completed") {
    return "completed";
  }

  return "idle";
}

export const statusLabels: Record<MonitorStatus, string> = {
  waiting: "Waiting",
  working: "Working",
  error: "Error",
  completed: "Completed",
  idle: "Idle"
};

export const statusRank: Record<MonitorStatus, number> = {
  waiting: 1,
  working: 2,
  error: 3,
  completed: 4,
  idle: 5
};
