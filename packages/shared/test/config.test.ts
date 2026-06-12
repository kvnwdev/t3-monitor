import { describe, expect, it } from "vitest";
import { getConfigStatus, isAllowedGithubUsername, parseAllowedUsers } from "../src";

describe("config helpers", () => {
  it("reports missing required config without values", () => {
    const status = getConfigStatus({ GITHUB_CLIENT_ID: "id" });

    expect(status.ready).toBe(false);
    expect(status.flags.githubClientId).toBe(true);
    expect(status.missing).toContain("CODEX_MONITOR_SECRET");
  });

  it("matches allowlisted GitHub usernames case-insensitively", () => {
    const allowed = parseAllowedUsers("Kevin, octocat");

    expect(isAllowedGithubUsername(allowed, "kevin")).toBe(true);
    expect(isAllowedGithubUsername(allowed, "OCTOCAT")).toBe(true);
    expect(isAllowedGithubUsername(allowed, "someone-else")).toBe(false);
  });
});
