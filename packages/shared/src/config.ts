import type { ConfigStatus } from "./contracts";

export const requiredConfigKeys = [
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "AUTH_SECRET",
  "CODEX_MONITOR_SECRET",
  "GITHUB_ALLOWED_USERS"
] as const;

export type RequiredConfigKey = (typeof requiredConfigKeys)[number];

export function getConfigStatus(env: Record<string, string | undefined>): ConfigStatus {
  const missing = requiredConfigKeys.filter((key) => !env[key]?.trim());

  return {
    ready: missing.length === 0,
    missing,
    flags: {
      githubClientId: Boolean(env.GITHUB_CLIENT_ID?.trim()),
      githubClientSecret: Boolean(env.GITHUB_CLIENT_SECRET?.trim()),
      authSecret: Boolean(env.AUTH_SECRET?.trim()),
      codexMonitorSecret: Boolean(env.CODEX_MONITOR_SECRET?.trim()),
      githubAllowedUsers: Boolean(env.GITHUB_ALLOWED_USERS?.trim())
    }
  };
}

export function parseAllowedUsers(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAllowedGithubUsername(allowedUsers: Set<string>, username: string | null | undefined): boolean {
  if (!username) {
    return false;
  }
  return allowedUsers.has(username.toLowerCase());
}
