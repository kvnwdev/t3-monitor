import type { MonitorClient } from "@codex-monitor/shared";
import { Settings } from "lucide-react";
import { IconButton } from "./ui";
import { cn } from "../lib/cn";

export function TopBar({ clients, socketConnected }: { clients: MonitorClient[]; socketConnected: boolean }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-zinc-950 px-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className={cn("size-2.5 rounded-full", socketConnected ? "bg-emerald-400" : "bg-rose-500")} />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {clients.length ? (
            clients.map((client) => (
              <span key={client.id} className="inline-flex items-center gap-2 rounded-md border border-white/10 px-2 py-1 text-xs font-medium text-zinc-200">
                <span className={cn("size-2 rounded-full", client.connectionStatus === "connected" ? "bg-emerald-400" : "bg-zinc-600")} />
                <span className="max-w-44 truncate">{client.label}</span>
              </span>
            ))
          ) : (
            <span className="text-sm text-zinc-500">No t3 clients</span>
          )}
        </div>
      </div>
      <a href="/setup" aria-label="Setup">
        <IconButton title="Setup">
          <Settings className="size-4" />
        </IconButton>
      </a>
    </header>
  );
}
