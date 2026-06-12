import { describe, expect, it } from "vitest";
import { extractT3PairingToken, mapT3Project, mapT3Thread, mapT3VcsStatus, normalizeT3Endpoint } from "../src";

describe("t3 adapter helpers", () => {
  it("normalizes http endpoints and websocket rpc URLs", () => {
    expect(normalizeT3Endpoint("mini.local:3000")).toEqual({
      baseUrl: "http://mini.local:3000",
      websocketUrl: "ws://mini.local:3000/ws"
    });
  });

  it("normalizes pasted pairing URLs to the server base URL", () => {
    expect(normalizeT3Endpoint("http://192.168.0.178:3773/pair#token=PB2GLGQDNVAG").baseUrl).toBe("http://192.168.0.178:3773");
    expect(extractT3PairingToken("http://192.168.0.178:3773/pair#token=PB2GLGQDNVAG")).toBe("PB2GLGQDNVAG");
  });

  it("maps raw t3 thread events into monitor contracts", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Fix CI",
      session: { id: "session-1", status: "running" },
      latestTurn: { id: "turn-1", state: "running" },
      pendingApprovals: true,
      vcs: { branch: "fix/ci", prNumber: 42, prState: "open" }
    });

    expect(thread.clientId).toBe("client-1");
    expect(thread.signals.hasPendingApprovals).toBe(true);
    expect(thread.vcs?.prNumber).toBe(42);
  });

  it("maps thread worktree paths into vcs cwd", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Fix CI",
      branch: "fix/ci",
      worktreePath: "/tmp/repo-worktree"
    });

    expect(thread.vcs).toMatchObject({ cwd: "/tmp/repo-worktree", branch: "fix/ci" });
  });

  it("falls back to project workspace root for vcs cwd", () => {
    const project = mapT3Project("client-1", {
      id: "project-1",
      title: "Repo",
      workspaceRoot: "/tmp/repo"
    });
    const thread = mapT3Thread(
      "client-1",
      {
        id: "thread-1",
        projectId: "project-1",
        title: "Fix CI"
      },
      project.workspaceRoot
    );

    expect(thread.vcs).toEqual({ cwd: "/tmp/repo" });
  });

  it("maps t3 vcs status pull request details into monitor vcs context", () => {
    expect(
      mapT3VcsStatus(
        { cwd: "/tmp/repo", branch: "feature/ci" },
        {
          local: { refName: "feature/ci" },
          remote: {
            pr: {
              number: 42,
              title: "Fix CI",
              url: "https://github.com/acme/repo/pull/42",
              baseRef: "main",
              headRef: "feature/ci",
              state: "open"
            }
          }
        }
      )
    ).toMatchObject({
      cwd: "/tmp/repo",
      branch: "feature/ci",
      prNumber: 42,
      prTitle: "Fix CI",
      prUrl: "https://github.com/acme/repo/pull/42",
      prBaseRef: "main",
      prHeadRef: "feature/ci",
      prState: "open",
      remoteStatus: "open"
    });
  });

  it("maps confirmed missing pull requests as no-pr", () => {
    expect(
      mapT3VcsStatus(
        { cwd: "/tmp/repo", branch: "feature/no-pr", prNumber: 42, prState: "open" },
        {
          local: { refName: "feature/no-pr" },
          remote: { pr: null }
        }
      )
    ).toEqual({
      cwd: "/tmp/repo",
      branch: "feature/no-pr",
      remoteStatus: "no-pr"
    });
  });

  it("maps stock t3 orchestration latest turn and session fields", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Analyze Odysseus chat architecture",
      latestTurn: {
        turnId: "turn-1",
        state: "completed",
        completedAt: "2026-06-12T15:29:02.171Z"
      },
      session: {
        threadId: "thread-1",
        status: "ready",
        activeTurnId: null
      }
    });

    expect(thread.latestTurn).toMatchObject({ id: "turn-1", state: "completed" });
    expect(thread.session).toMatchObject({ id: "thread-1", status: "idle" });
  });

  it("treats ready sessions with an active turn as working", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Working thread",
      session: {
        threadId: "thread-1",
        status: "ready",
        activeTurnId: "turn-1"
      },
      latestTurn: {
        turnId: "turn-1",
        state: "running"
      }
    });

    expect(thread.session?.status).toBe("running");
    expect(thread.latestTurn?.state).toBe("running");
  });

  it("maps t3 pending user input counts into waiting signals", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Awaiting input",
      pendingUserInputCount: 1
    });

    expect(thread.signals.hasPendingUserInput).toBe(true);
  });

  it("derives pending user input from unresolved full-snapshot activities", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Awaiting input",
      activities: [
        {
          kind: "user-input.requested",
          payload: { requestId: "input-1" }
        }
      ]
    });

    expect(thread.signals.hasPendingUserInput).toBe(true);
  });

  it("clears pending user input when full-snapshot activities are resolved", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Input resolved",
      activities: [
        {
          kind: "user-input.requested",
          payload: { requestId: "input-1" }
        },
        {
          kind: "user-input.resolved",
          payload: { requestId: "input-1" }
        }
      ]
    });

    expect(thread.signals.hasPendingUserInput).toBe(false);
  });

  it("hides deleted t3 threads like archived threads", () => {
    const thread = mapT3Thread("client-1", {
      id: "thread-1",
      projectId: "project-1",
      title: "Deleted thread",
      archivedAt: null,
      deletedAt: "2026-04-16T21:42:05.826Z"
    });

    expect(thread.archived).toBe(true);
  });
});
