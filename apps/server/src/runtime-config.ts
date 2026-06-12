import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import dotenv from "dotenv";
import { getConfigStatus, parseAllowedUsers, type ConfigStatus } from "@codex-monitor/shared";

export type RuntimeConfig = {
  port: number;
  dataDir: string;
  databasePath: string;
  logsDir: string;
  authUrl: string;
  githubClientId: string | undefined;
  githubClientSecret: string | undefined;
  authSecret: string | undefined;
  codexMonitorSecret: string | undefined;
  allowedUsers: Set<string>;
  status: ConfigStatus;
};

export function loadRuntimeConfig(env = process.env): RuntimeConfig {
  const dataDir = expandHome(env.CODEX_MONITOR_DATA_DIR || "~/.code-monitor");
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(path.join(dataDir, "logs"), { recursive: true });

  const envFile = path.join(dataDir, "codex-monitor.env");
  if (existsSync(envFile)) {
    dotenv.config({ path: envFile, override: false });
  }

  const mergedEnv = process.env;
  const port = Number.parseInt(mergedEnv.PORT || "4311", 10);
  const status = getConfigStatus(mergedEnv);

  return {
    port: Number.isFinite(port) ? port : 4311,
    dataDir,
    databasePath: path.join(dataDir, "codex-monitor.sqlite"),
    logsDir: path.join(dataDir, "logs"),
    authUrl: mergedEnv.AUTH_URL || `http://localhost:${Number.isFinite(port) ? port : 4311}`,
    githubClientId: mergedEnv.GITHUB_CLIENT_ID,
    githubClientSecret: mergedEnv.GITHUB_CLIENT_SECRET,
    authSecret: mergedEnv.AUTH_SECRET,
    codexMonitorSecret: mergedEnv.CODEX_MONITOR_SECRET,
    allowedUsers: parseAllowedUsers(mergedEnv.GITHUB_ALLOWED_USERS),
    status
  };
}

export function expandHome(value: string): string {
  if (value === "~") {
    return homedir();
  }
  if (value.startsWith("~/")) {
    return path.join(homedir(), value.slice(2));
  }
  return path.resolve(value);
}
