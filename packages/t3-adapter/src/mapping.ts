import type { MonitorThread, ThreadSignals, VcsContext } from "@codex-monitor/shared";
import type { T3Project } from "./types";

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
  pendingApprovalCount?: unknown;
  pendingUserInputCount?: unknown;
  hasPendingApprovals?: unknown;
  hasPendingUserInput?: unknown;
  hasActionableProposedPlan?: unknown;
  proposedPlan?: {
    actionable?: unknown;
  };
  activities?: unknown;
  vcs?: {
    branch?: unknown;
    prNumber?: unknown;
    prState?: unknown;
  };
  branch?: unknown;
  worktreePath?: unknown;
  cwd?: unknown;
  updatedAt?: unknown;
};

type RawT3Project = {
  id?: unknown;
  projectId?: unknown;
  title?: unknown;
  name?: unknown;
  workspaceRoot?: unknown;
  rootPath?: unknown;
  cwd?: unknown;
};

type RawVcsStatus = {
  local?: {
    refName?: unknown;
  };
  remote?: {
    pr?: unknown;
  } | null;
  refName?: unknown;
  branch?: unknown;
  pr?: unknown;
};

export function mapT3Thread(clientId: string, raw: RawT3Thread, projectWorkspaceRoot?: string): MonitorThread {
  const id = asString(raw.id) ?? asString(raw.threadId);
  const projectId = asString(raw.projectId);

  if (!id || !projectId) {
    throw new Error("t3 thread is missing id or projectId");
  }

  const signals: ThreadSignals = {
    hasPendingApprovals: signal(raw.pendingApprovals, raw.hasPendingApprovals, raw.pendingApprovalCount),
    hasPendingUserInput: signal(raw.pendingUserInput, raw.hasPendingUserInput, raw.pendingUserInputCount) || hasOpenUserInputActivity(raw.activities),
    hasActionableProposedPlan: signal(raw.proposedPlan?.actionable, raw.hasActionableProposedPlan)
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
    vcs: mapVcs(raw.vcs, raw, projectWorkspaceRoot),
    updatedAt: asIsoDate(raw.updatedAt)
  };
}

export function mapT3Project(clientId: string, raw: RawT3Project): T3Project {
  const id = asString(raw.id) ?? asString(raw.projectId);
  if (!id) {
    throw new Error("t3 project is missing id");
  }

  const workspaceRoot = asString(raw.workspaceRoot) ?? asString(raw.rootPath) ?? asString(raw.cwd);
  const project: T3Project = {
    id,
    clientId,
    title: asString(raw.title) ?? asString(raw.name) ?? "Untitled project"
  };
  if (workspaceRoot) {
    project.workspaceRoot = workspaceRoot;
  }
  return project;
}

export function mapT3VcsStatus(base: VcsContext | undefined, raw: RawVcsStatus): VcsContext | undefined {
  const branch = asString(raw.local?.refName) ?? asString(raw.refName) ?? asString(raw.branch) ?? base?.branch;
  const remote = raw.remote && typeof raw.remote === "object" ? raw.remote : undefined;
  const rawPr = remote && "pr" in remote ? remote.pr : raw.pr;
  const pr = rawPr && typeof rawPr === "object" ? (rawPr as Record<string, unknown>) : undefined;

  if (pr) {
    const prState = normalizePrState(pr.state);
    return compactVcs({
      ...base,
      branch: branch ?? asString(pr.headRef) ?? asString(pr.headRefName) ?? base?.branch,
      prNumber: asPositiveInteger(pr.number) ?? base?.prNumber,
      prTitle: asString(pr.title) ?? base?.prTitle,
      prUrl: asString(pr.url) ?? base?.prUrl,
      prBaseRef: asString(pr.baseRef) ?? asString(pr.baseRefName) ?? base?.prBaseRef,
      prHeadRef: asString(pr.headRef) ?? asString(pr.headRefName) ?? base?.prHeadRef,
      prState: prState ?? base?.prState,
      remoteStatus: prState === "draft" ? "open" : prState ?? base?.remoteStatus ?? "unknown"
    });
  }

  if (remote && "pr" in remote && rawPr === null) {
    return compactVcs({
      cwd: base?.cwd,
      branch,
      remoteStatus: "no-pr"
    });
  }

  return compactVcs({
    ...base,
    branch,
    remoteStatus: base?.remoteStatus ?? (remote ? "unknown" : undefined)
  });
}

function mapVcs(raw: RawT3Thread["vcs"], thread: RawT3Thread, projectWorkspaceRoot?: string): VcsContext | undefined {
  const cwd = asString(thread.worktreePath) ?? asString(thread.cwd) ?? projectWorkspaceRoot;
  if (!raw && !thread.branch && !cwd) {
    return undefined;
  }

  const prNumber = asPositiveInteger(raw?.prNumber);
  const prState = normalizePrState(raw?.prState);
  const branch = asString(raw?.branch) ?? asString(thread.branch);

  if (!cwd && !branch && !prNumber && !prState) {
    return undefined;
  }

  return compactVcs({ cwd, branch, prNumber, prState, remoteStatus: prState === "draft" ? "open" : prState });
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

function signal(...values: unknown[]): boolean {
  for (const value of values) {
    if (typeof value === "boolean") {
      if (value) {
        return true;
      }
      continue;
    }
    if (typeof value === "number") {
      if (value > 0) {
        return true;
      }
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length > 0) {
        return true;
      }
      continue;
    }
    if (typeof value === "string") {
      if (value.trim()) {
        return true;
      }
      continue;
    }
    if (value && typeof value === "object") {
      return true;
    }
  }
  return false;
}

function hasOpenUserInputActivity(value: unknown): boolean {
  if (!Array.isArray(value)) {
    return false;
  }

  const openRequestIds = new Set<string>();
  let hasUnidentifiedOpenRequest = false;

  for (const activity of value) {
    if (!activity || typeof activity !== "object") {
      continue;
    }
    const record = activity as { kind?: unknown; type?: unknown; requestId?: unknown; payload?: { requestId?: unknown; detail?: unknown }; detail?: unknown };
    const kind = asString(record.kind) ?? asString(record.type);
    const requestId = asString(record.requestId) ?? asString(record.payload?.requestId);

    if (kind === "user-input.requested") {
      if (requestId) {
        openRequestIds.add(requestId);
      } else {
        hasUnidentifiedOpenRequest = true;
      }
    }

    if (kind === "user-input.resolved" && requestId) {
      openRequestIds.delete(requestId);
    }

    if (kind === "provider.user-input.respond.failed") {
      const detail = (asString(record.detail) ?? asString(record.payload?.detail) ?? "").toLowerCase();
      if (detail.includes("stale pending user-input request") || detail.includes("unknown pending user-input request")) {
        if (requestId) {
          openRequestIds.delete(requestId);
        }
        continue;
      }
      if (requestId) {
        openRequestIds.add(requestId);
      } else {
        hasUnidentifiedOpenRequest = true;
      }
    }
  }

  return hasUnidentifiedOpenRequest || openRequestIds.size > 0;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asPositiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function normalizePrState(value: unknown): VcsContext["prState"] | undefined {
  return value === "open" || value === "closed" || value === "merged" || value === "draft" ? value : undefined;
}

function compactVcs(input: VcsContext): VcsContext | undefined {
  const output: VcsContext = {};
  for (const [key, value] of Object.entries(input) as Array<[keyof VcsContext, VcsContext[keyof VcsContext]]>) {
    if (value !== undefined && value !== "") {
      Object.assign(output, { [key]: value });
    }
  }
  return Object.keys(output).length ? output : undefined;
}

function asIsoDate(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
