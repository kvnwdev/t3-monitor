import { describe, expect, it } from "vitest";
import { displayPreferencesSchema, setupSnapshotSchema } from "../src/contracts";

describe("contracts", () => {
  it("parses setup snapshots with discovered and watched projects", () => {
    const snapshot = setupSnapshotSchema.parse({
      config: {
        ready: true,
        missing: [],
        flags: {
          githubClientId: true,
          githubClientSecret: true,
          authSecret: true,
          codexMonitorSecret: true,
          githubAllowedUsers: true
        }
      },
      clients: [
        {
          id: "c1",
          label: "Office Mini",
          endpoint: "http://mini.local:3000",
          connectionStatus: "connected"
        }
      ],
      watchedProjects: [{ id: "p1", clientId: "c1", title: "codex-monitor", groupTitle: "Monitor" }],
      discoveredProjects: [{ id: "p1", clientId: "c1", title: "codex-monitor", groupTitle: "Monitor", source: "discovered" }],
      preferences: {}
    });

    expect(snapshot.preferences).toEqual({
      density: "comfortable",
      showVcsContext: true,
      archivedFadeMs: 2200
    });
    expect(snapshot.discoveredProjects[0]?.source).toBe("discovered");
  });

  it("keeps display preference defaults stable", () => {
    expect(displayPreferencesSchema.parse({})).toEqual({
      density: "comfortable",
      showVcsContext: true,
      archivedFadeMs: 2200
    });
  });
});
