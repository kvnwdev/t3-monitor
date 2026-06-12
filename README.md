# T3 Monitor

Large-screen monitor for selected stock [t3code](https://github.com/pingdotgg/t3code) projects.

This project came out of wanting a simple always-on status board for t3code threads: pair one or more stock t3code servers, choose the projects you care about, and put the monitor on a screen somewhere. It is intentionally just a monitor. It does not fork t3code, replace t3code, or integrate directly with the Codex App Server.

The current build runs well as a Mac Mini hub on `http://localhost:4311`, but the code is meant to be easy to adapt. Use it for a wall display, a desk display, a team monitor, or as a base for your own workflow UI.

## What It Does

- Connects to stock t3code servers using t3 pairing credentials.
- Shows selected t3code projects as large, readable monitor rows.
- Groups linked projects that represent the same repo on different devices.
- Sorts projects with the most recent working thread toward the top.
- Hides archived threads after a short fade.
- Uses GitHub OAuth and a username allowlist for access.
- Stores local config in SQLite under `~/.code-monitor`.

## Relationship To t3code

This repository is built around the public t3code project from Ping:

https://github.com/pingdotgg/t3code

t3code owns the actual project/thread/session runtime. T3 Monitor only observes t3code through its existing pairing, HTTP, and WebSocket surfaces, then renders a focused monitor view. The adapter code in `packages/t3-adapter` is intentionally small so protocol changes can be handled there without changing the rest of the app.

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

## Contributing

Contributions are welcome. The most useful areas are:

- Better stock t3code protocol coverage in `packages/t3-adapter`.
- More reliable live event handling across t3code versions.
- Display layouts for different monitor sizes.
- Setup and launchd polish for always-on devices.

Please keep the core idea intact: this should remain a monitor for stock t3code, with small, understandable integration points.

## License

MIT. See [LICENSE](./LICENSE).
