# Codex Monitor

Large-screen monitor for selected stock t3code projects. The Mac Mini runs one authenticated Hono process in production on `http://localhost:4311`; development runs split Vite web and backend servers.

## Commands

```bash
pnpm install
pnpm dev
pnpm build
pnpm test
```

## Runtime Config

Create `~/.code-monitor/codex-monitor.env` or export these variables before starting the server:

```bash
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
AUTH_SECRET=...
CODEX_MONITOR_SECRET=...
GITHUB_ALLOWED_USERS=octocat,another-user
PORT=4311
```

Missing config does not prevent startup. The app shows a setup checklist and secret values are never echoed.

## Production

```bash
pnpm build
node apps/server/dist/index.js
```

Production data defaults to `~/.code-monitor`:

- SQLite: `~/.code-monitor/codex-monitor.sqlite`
- Logs: `~/.code-monitor/logs`
- Env guidance: `~/.code-monitor/codex-monitor.env`

Launchd support lives in `launchd/com.codex-monitor.plist.template` and `scripts/install-launchd.sh`.
