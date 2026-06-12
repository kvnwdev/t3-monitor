import { useEffect, useMemo, useState } from "react";
import { applyMonitorEvent, createEmptyMonitorState, monitorEventSchema, pruneArchivedThreads, selectVisibleTiles, type MonitorState } from "@codex-monitor/shared";

export function useMonitorSocket() {
  const [state, setState] = useState<MonitorState>(() => createEmptyMonitorState());
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | undefined;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${protocol}//${window.location.host}/ws`);

      socket.addEventListener("open", () => setConnected(true));
      socket.addEventListener("close", () => {
        setConnected(false);
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 1500);
        }
      });
      socket.addEventListener("message", (message) => {
        const event = monitorEventSchema.parse(JSON.parse(String(message.data)));
        setState((current) => applyMonitorEvent(current, event));
      });
    };

    connect();
    const pruneTimer = window.setInterval(() => {
      setState((current) => pruneArchivedThreads(current));
    }, 500);

    return () => {
      disposed = true;
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }
      window.clearInterval(pruneTimer);
      socket?.close();
    };
  }, []);

  const tiles = useMemo(() => selectVisibleTiles(state), [state]);
  return { state, tiles, connected };
}
