#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="${CODEX_MONITOR_DATA_DIR:-"$HOME/.code-monitor"}"
PLIST_DIR="$HOME/Library/LaunchAgents"
PLIST_PATH="$PLIST_DIR/com.codex-monitor.plist"
NODE_PATH="$(command -v node)"

mkdir -p "$DATA_DIR/logs" "$PLIST_DIR"

if [[ ! -f "$DATA_DIR/codex-monitor.env" ]]; then
  cat > "$DATA_DIR/codex-monitor.env" <<'ENV'
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
AUTH_SECRET=
CODEX_MONITOR_SECRET=
GITHUB_ALLOWED_USERS=
PORT=4311
ENV
  echo "Created $DATA_DIR/codex-monitor.env"
fi

sed \
  -e "s#__NODE__#$NODE_PATH#g" \
  -e "s#__REPO__#$REPO_ROOT#g" \
  -e "s#__HOME__#$HOME#g" \
  "$REPO_ROOT/launchd/com.codex-monitor.plist.template" > "$PLIST_PATH"

launchctl unload "$PLIST_PATH" >/dev/null 2>&1 || true
launchctl load "$PLIST_PATH"
echo "Installed and loaded $PLIST_PATH"
