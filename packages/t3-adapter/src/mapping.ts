import type { MonitorThread, ThreadSignals, VcsContext } from "@codex-monitor/shared";

type RawT3Thread = {
  id?: unknown;
  threadId?: unknown;
  projectId?: unknown;
  title?: unknown;
  archived?: unknown;
  archivedAt?: unknown;
  deletedAt?: unknown;
  session?: {
    id?: unknown;
    sessionId?: unknown;
    threadId?: unknown;
    status?: unknown;
    activeTurnId?: unknown;
  };
  latestTurn?: {
    id?: unknown;
    turnId?: unknown;
    state?: unknown;
    summary?: unknown;
    updatedAt?: unknown;
    requestedAt?: unknown;
    startedAt?: unknown;
    completedAt?: unknown;
  };
  pendingApprovals?: unknown;
  pendingUserInput?: unknown;
  hasPendingApprovals?: unknown;
  hasPendingUserInput?: unknown;
  hasActionableProposedPlan?: unknown;
  proposedPlan?: {
    actionable?: unknown;
  };
  vcs?: {
    branch?: unknown;
    prNumber?: unknown;
    prState?: unknown;
  };
  branch?: unknown;
  updatedAt?: unknown;
};

export function mapT3Thread(clientId: string, raw: RawT3Thread): MonitorThread {
  const id = asString(raw.id) ?? asString(raw.threadId);
  const projectId = asString(raw.projectId);

  if (!id || !projectId) {
    throw new Error("t3 thread is missing id or projectId");
  }

  const signals: ThreadSignals = {
    hasPendingApprovals: Boolean(raw.pendingApprovals ?? raw.hasPendingApprovals),
    hasPendingUserInput: Boolean(raw.pendingUserInput ?? raw.hasPendingUserInput),
    hasActionableProposedPlan: Boolean(raw.proposedPlan?.actionable ?? raw.hasActionableProposedPlan)
  };

  return {
    id,
    clientId,
    projectId,
    title: asString(raw.title) ?? "Untitled thread",
    archived: Boolean(raw.archived ?? raw.archivedAt ?? raw.deletedAt),
    session: raw.session
      ? {
          id: asString(raw.session.id) ?? asString(raw.session.sessionId) ?? asString(raw.session.threadId) ?? id,
          status: normalizeSessionStatus(raw.session.status, raw.session.activeTurnId)
        }
      : undefined,
    latestTurn: raw.latestTurn
      ? {
          id: asString(raw.latestTurn.id) ?? asString(raw.latestTurn.turnId) ?? id,
          state: normalizeTurnState(raw.latestTurn.state),
          summary: asString(raw.latestTurn.summary),
          updatedAt:
            asIsoDate(raw.latestTurn.updatedAt) ??
            asIsoDate(raw.latestTurn.completedAt) ??
            asIsoDate(raw.latestTurn.startedAt) ??
            asIsoDate(raw.latestTurn.requestedAt)
        }
      : undefined,
    signals,
    vcs: mapVcs(raw.vcs, raw),
    updatedAt: asIsoDate(raw.updatedAt)
  };
}

export function mapT3Project(clientId: string, raw: { id?: unknown; projectId?: unknown; title?: unknown; name?: unknown }) {
  const id = asString(raw.id) ?? asString(raw.projectId);
  if (!id) {
    throw new Error("t3 project is missing id");
  }

  return {
    id,
    clientId,
    title: asString(raw.title) ?? asString(raw.name) ?? "Untitled project"
  };
}

function mapVcs(raw: RawT3Thread["vcs"], thread: RawT3Thread): VcsContext | undefined {
  if (!raw && !thread.branch) {
    return undefined;
  }

  const prNumber = typeof raw?.prNumber === "number" && Number.isInteger(raw.prNumber) && raw.prNumber > 0 ? raw.prNumber : undefined;
  const prState = raw?.prState === "open" || raw?.prState === "closed" || raw?.prState === "merged" || raw?.prState === "draft" ? raw.prState : undefined;
  const branch = asString(raw?.branch) ?? asString(thread.branch);

  if (!branch && !prNumber && !prState) {
    return undefined;
  }

  return { branch, prNumber, prState };
}

function normalizeSessionStatus(value: unknown, activeTurnId?: unknown): "starting" | "running" | "idle" | "completed" | "error" | undefined {
  if (value === "running" || (value === "ready" && asString(activeTurnId))) {
    return "running";
  }
  if (value === "starting" || value === "running" || value === "idle" || value === "completed" || value === "error") {
    return value;
  }
  if (value === "connecting") {
    return "starting";
  }
  if (value === "ready") {
    return "idle";
  }
  if (value === "interrupted" || value === "stopped" || value === "closed") {
    return "completed";
  }
  return undefined;
}

function normalizeTurnState(value: unknown): "queued" | "running" | "completed" | "error" {
  if (value === "queued" || value === "running" || value === "completed" || value === "error") {
    return value;
  }
  if (value === "interrupted") {
    return "completed";
  }
  return "queued";
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asIsoDate(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
