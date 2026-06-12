import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeT3Adapter } from "@codex-monitor/t3-adapter";
import { createApp, createAppDeps } from "../src/app";
import { createDatabase } from "../src/db";
import type { RuntimeConfig } from "../src/runtime-config";

export function createTestServer(configOverrides: Partial<RuntimeConfig> = {}) {
  process.env.NODE_ENV = "test";
  const dataDir = mkdtempSync(path.join(tmpdir(), "codex-monitor-test-"));
  mkdirSync(path.join(dataDir, "logs"), { recursive: true });

  const config: RuntimeConfig = {
    port: 4311,
    dataDir,
    databasePath: path.join(dataDir, "test.sqlite"),
    logsDir: path.join(dataDir, "logs"),
    authUrl: "http://localhost:4311",
    githubClientId: "id",
    githubClientSecret: "secret",
    authSecret: "auth-secret",
    codexMonitorSecret: "monitor-secret",
    allowedUsers: new Set(["tester"]),
    status: {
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
    ...configOverrides
  };

  const { db, sqlite } = createDatabase(config.databasePath);
  const adapter = new FakeT3Adapter();
  const deps = createAppDeps({ config, db, adapter });
  const webDistDir = path.join(dataDir, "web-dist");
  mkdirSync(webDistDir, { recursive: true });
  writeFileSync(path.join(webDistDir, "index.html"), "<!doctype html><title>test</title>");

  return {
    app: createApp({ ...deps, webDistDir }),
    deps,
    db,
    sqlite,
    adapter,
    config
  };
}

export function authedInit(init: RequestInit = {}): RequestInit {
  return {
    ...init,
    headers: {
      "x-codex-monitor-test-user": "tester",
      ...(init.headers ?? {})
    }
  };
}
