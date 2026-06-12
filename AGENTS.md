# Codex Monitor Agent Guide

## Project Shape

Codex Monitor is a large-screen status monitor for selected stock `t3code` projects. The production target is one authenticated Hono process on a Mac Mini, usually at `http://localhost:4311`; development runs the server and web app as separate Vite-backed processes.

Workspace layout:

- `apps/server`: Hono API, Auth.js GitHub OAuth, SQLite/Drizzle persistence, WebSocket fanout, runtime config, and t3 connection management.
- `apps/web`: React monitor and setup UI.
- `packages/shared`: Zod contracts, status/reducer/config helpers shared by server, web, and tests.
- `packages/t3-adapter`: Minimal local adapter boundary for stock `t3code` integration.
- `launchd` and `scripts`: Mac Mini production install support.

## Architecture Rules

- Treat `t3code` as the source of truth for monitor data. Do not have the browser call Codex App Server or t3 internals directly.
- Keep the t3 integration behind `packages/t3-adapter`. Do not fork or vendor a full `t3code` distribution unless the user explicitly asks to own updater, release, packaging, and smoke-test surface area.
- Keep the app shape simple: `/` is the monitor view and `/setup` is the setup/configuration view.
- Prefer typed, shared contracts in `packages/shared/src/contracts.ts` for all server/web data crossing process boundaries. Add or update Zod schemas with the TypeScript types.
- Persist local state through SQLite/Drizzle in `apps/server/src/db` and `apps/server/src/store.ts`; avoid browser-local state as a source of truth for clients, watched projects, credentials, or preferences.
- Credentials must stay server-side. Pairing credentials are encrypted with `CODEX_MONITOR_SECRET`; never log or echo secret values.
- Missing required config should leave the app running and surface setup status. Do not make ordinary startup fail solely because OAuth or monitor secrets are absent.
- Default runtime/config location is `~/.code-monitor`; default port is `4311`.

## UI Rules

- The main monitor view is for a distant large display: dark, high contrast, huge status text, and fast scanning.
- Disconnected clients should be visible as small chrome/status context, not as large primary tiles.
- Keep setup controls practical and compact. This is an authenticated tool, not a marketing site.
- Preserve the existing React/Tailwind style in `apps/web/src/App.tsx`, `apps/web/src/components`, and `apps/web/src/styles.css`.

## Commands

Use pnpm from the repository root.

```bash
pnpm install
pnpm dev
pnpm build
pnpm check
pnpm test
```

Targeted commands:

```bash
pnpm --filter @codex-monitor/server check
pnpm --filter @codex-monitor/web check
pnpm --filter @codex-monitor/shared check
pnpm --filter @codex-monitor/t3-adapter check
pnpm --filter @codex-monitor/server test
pnpm --filter @codex-monitor/web test
pnpm --filter @codex-monitor/shared test
pnpm --filter @codex-monitor/t3-adapter test
```

For production smoke checks:

```bash
pnpm build
node apps/server/dist/index.js
```

## Config

Runtime config can come from exported env vars or `~/.code-monitor/codex-monitor.env`.

Required for a fully ready app:

- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- `AUTH_SECRET`
- `CODEX_MONITOR_SECRET`
- `GITHUB_ALLOWED_USERS`

Optional/common:

- `PORT`
- `AUTH_URL`
- `CODEX_MONITOR_DATA_DIR`

Do not commit real local config, database files, credentials, pairing tokens, logs, or generated runtime state.

## Testing Guidance

- Changes to shared contracts, status mapping, reducers, or config helpers need shared package tests.
- API/auth/storage changes need server tests in `apps/server/test`.
- Adapter mapping or endpoint behavior needs `packages/t3-adapter/test`.
- UI rendering logic needs focused React tests under `apps/web/src`.
- For frontend changes, run the relevant build/check and verify in a browser when layout or interaction changes are visible.

## Working Notes

- The repository may be early-stage and fully untracked. Do not use a broad untracked `git status` as evidence that files are yours.
- Keep edits narrow and consistent with the existing package boundaries.
- If adding new cross-package behavior, update shared contracts first, then server/store/hub logic, then web consumers.
- Avoid adding compatibility layers, broad fallbacks, or raw string protocols when a typed shared contract is practical.
