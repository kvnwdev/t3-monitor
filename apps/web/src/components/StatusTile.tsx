import type { MonitorTile } from "@codex-monitor/shared";
import { statusLabels } from "@codex-monitor/shared";
import { GitPullRequest } from "lucide-react";
import { cn } from "../lib/cn";

const statusClasses: Record<MonitorTile["status"], string> = {
  waiting: "border-amber-300 bg-amber-300 text-zinc-950 shadow-[0_0_60px_rgba(252,211,77,0.28)]",
  working: "border-sky-300 bg-sky-400 text-zinc-950 shadow-[0_0_60px_rgba(56,189,248,0.25)]",
  error: "border-rose-300 bg-rose-500 text-white shadow-[0_0_60px_rgba(244,63,94,0.28)]",
  completed: "border-emerald-300 bg-emerald-500 text-zinc-950 shadow-[0_0_60px_rgba(16,185,129,0.22)]",
  idle: "border-zinc-700 bg-zinc-900 text-zinc-100"
};

export function StatusTile({ tile }: { tile: MonitorTile }) {
  return (
    <article
      className={cn(
        "min-h-64 rounded-lg border-2 p-6 transition duration-700",
        statusClasses[tile.status],
        tile.fadingOut && "scale-[0.98] opacity-30"
      )}
    >
      <div className="flex h-full flex-col justify-between gap-6">
        <div className="min-w-0">
          <div className="text-5xl font-black uppercase leading-none tracking-normal xl:text-7xl">{statusLabels[tile.status]}</div>
          <h2 className="mt-5 line-clamp-3 text-2xl font-bold leading-tight tracking-normal xl:text-4xl">{tile.title}</h2>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 text-sm font-semibold uppercase tracking-normal opacity-80 xl:text-base">
          <span className="min-w-0 truncate">
            {tile.clientLabel} / {tile.projectTitle}
          </span>
          {tile.vcs ? (
            <span className="inline-flex max-w-full items-center gap-2 truncate rounded-md bg-black/15 px-2 py-1 normal-case">
              <GitPullRequest className="size-4 shrink-0" aria-hidden="true" />
              {tile.vcs.branch ? <span className="truncate">{tile.vcs.branch}</span> : null}
              {tile.vcs.prNumber ? <span>#{tile.vcs.prNumber}</span> : null}
              {tile.vcs.prState ? <span>{tile.vcs.prState}</span> : null}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
