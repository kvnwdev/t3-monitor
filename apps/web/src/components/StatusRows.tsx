import type { MonitorTile } from "@codex-monitor/shared";
import { statusLabels } from "@codex-monitor/shared";
import { GitPullRequest } from "lucide-react";
import { cn } from "../lib/cn";

const rowClasses: Record<MonitorTile["status"], string> = {
  waiting: "border-amber-300/80 bg-amber-300/12",
  working: "border-sky-300/80 bg-sky-400/12",
  error: "border-rose-300/80 bg-rose-500/12",
  completed: "border-emerald-300/80 bg-emerald-500/10",
  idle: "border-zinc-700 bg-zinc-950"
};

const statusClasses: Record<MonitorTile["status"], string> = {
  waiting: "bg-amber-300 text-zinc-950",
  working: "bg-sky-400 text-zinc-950",
  error: "bg-rose-500 text-white",
  completed: "bg-emerald-500 text-zinc-950",
  idle: "bg-zinc-800 text-zinc-100"
};

export type ProjectTileGroup = {
  key: string;
  projectTitle: string;
  clientLabel: string;
  tiles: MonitorTile[];
};

export function StatusRows({ groups }: { groups: ProjectTileGroup[] }) {
  return (
    <div className="grid gap-8">
      {groups.map((group) => (
        <section key={group.key} className="min-w-0">
          <div className="mb-3 flex min-w-0 items-end justify-between gap-4 border-b border-white/10 pb-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold uppercase text-zinc-500">{group.clientLabel}</div>
              <h2 className="truncate text-3xl font-black uppercase leading-none tracking-normal text-zinc-100 md:text-5xl">{group.projectTitle}</h2>
            </div>
            <div className="shrink-0 text-sm font-semibold text-zinc-500">{group.tiles.length}</div>
          </div>
          <div className="border-y border-white/10">
            {group.tiles.map((tile) => (
              <StatusRow key={tile.threadId} tile={tile} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function StatusRow({ tile }: { tile: MonitorTile }) {
  return (
    <article
      className={cn(
        "grid min-h-24 grid-cols-1 gap-3 border-l-4 border-t border-white/10 px-4 py-4 transition duration-700 first:border-t-0 md:grid-cols-[11rem_minmax(0,1fr)_auto] md:items-center md:gap-5",
        rowClasses[tile.status],
        tile.fadingOut && "opacity-30"
      )}
    >
      <div className={cn("w-fit rounded-md px-3 py-2 text-2xl font-black uppercase leading-none tracking-normal md:w-full md:text-center", statusClasses[tile.status])}>
        {statusLabels[tile.status]}
      </div>
      <h3 className="min-w-0 text-2xl font-bold leading-tight tracking-normal text-zinc-50 md:text-4xl">{tile.title}</h3>
      <div className="flex min-w-0 flex-wrap items-center gap-3 text-sm font-semibold text-zinc-400 md:justify-end md:text-base">
        {tile.vcs ? (
          <span className="inline-flex max-w-full items-center gap-2 truncate rounded-md bg-black/20 px-2 py-1">
            <GitPullRequest className="size-4 shrink-0" aria-hidden="true" />
            {tile.vcs.branch ? <span className="truncate">{tile.vcs.branch}</span> : null}
            {tile.vcs.prNumber ? <span className="shrink-0">#{tile.vcs.prNumber}</span> : null}
            {tile.vcs.prState ? <span className="shrink-0">{tile.vcs.prState}</span> : null}
          </span>
        ) : null}
      </div>
    </article>
  );
}
