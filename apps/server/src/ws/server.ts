import type { Server as HttpServer, IncomingMessage } from "node:http";
import type { Socket } from "node:net";
import { WebSocketServer } from "ws";
import { and, eq, gt } from "drizzle-orm";
import type { AppDb } from "../db";
import { sessions } from "../db";
import type { RuntimeConfig } from "../runtime-config";
import type { MonitorHub } from "../monitor/hub";

export function attachMonitorWebSocket(server: HttpServer, deps: { config: RuntimeConfig; db: AppDb; hub: MonitorHub }): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", async (request: IncomingMessage, socket: Socket, head: Buffer) => {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (url.pathname !== "/ws") {
      return;
    }

    if (!deps.config.status.ready || !(await isAuthenticatedWsRequest(request, deps.db))) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (websocket) => {
      wss.emit("connection", websocket, request);
    });
  });

  wss.on("connection", (websocket) => {
    const snapshot = deps.hub.snapshot();
    websocket.send(JSON.stringify({ type: "snapshot", sequence: snapshot.sequence, snapshot }));
    const unsubscribe = deps.hub.subscribe((event) => {
      if (websocket.readyState === websocket.OPEN) {
        websocket.send(JSON.stringify(event));
      }
    });
    websocket.on("close", unsubscribe);
  });

  return wss;
}

async function isAuthenticatedWsRequest(request: IncomingMessage, db: AppDb): Promise<boolean> {
  if (process.env.NODE_ENV === "test" && request.headers["x-codex-monitor-test-user"]) {
    return true;
  }

  const token = readSessionToken(request.headers.cookie);
  if (!token) {
    return false;
  }

  const row = db
    .select({ sessionToken: sessions.sessionToken })
    .from(sessions)
    .where(and(eq(sessions.sessionToken, token), gt(sessions.expires, new Date())))
    .get();
  return Boolean(row);
}

function readSessionToken(cookieHeader: string | undefined): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  const cookies = new Map(
    cookieHeader.split(";").map((cookie) => {
      const [name = "", ...valueParts] = cookie.trim().split("=");
      return [name, decodeURIComponent(valueParts.join("="))] as const;
    })
  );

  return (
    cookies.get("authjs.session-token") ??
    cookies.get("__Secure-authjs.session-token") ??
    cookies.get("next-auth.session-token") ??
    cookies.get("__Secure-next-auth.session-token")
  );
}
