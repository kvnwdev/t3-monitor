import type { VcsContext } from "@codex-monitor/shared";
import { GitPullRequest } from "lucide-react";
import { cn } from "../lib/cn";

const prStateClasses: Record<"open" | "closed" | "merged" | "draft" | "no-pr", string> = {
  open: "bg-sky-400/20 text-sky-100 ring-sky-300/30",
  draft: "bg-sky-400/20 text-sky-100 ring-sky-300/30",
  merged: "bg-emerald-400/20 text-emerald-100 ring-emerald-300/30",
  closed: "bg-rose-400/15 text-rose-100 ring-rose-300/25",
  "no-pr": "bg-white/10 text-zinc-300 ring-white/15"
};

export function VcsBadge({ vcs }: { vcs: VcsContext | undefined }) {
  const state = vcs ? displayPrState(vcs) : undefined;
  const hasPrText = Boolean(vcs?.prNumber || state);
  const hasContent = Boolean(vcs?.branch || hasPrText);

  if (!vcs || !hasContent) {
    return null;
  }

  const prContent = hasPrText ? (
    <>
      {vcs.prNumber ? <span className="shrink-0">#{vcs.prNumber}</span> : null}
      {state ? <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-black uppercase ring-1", prStateClasses[state])}>{state === "no-pr" ? "no PR" : state}</span> : null}
    </>
  ) : null;

  return (
    <span className="inline-flex max-w-full items-center gap-2 truncate rounded-md bg-black/20 px-2 py-1 normal-case">
      <GitPullRequest className="size-4 shrink-0" aria-hidden="true" />
      {vcs.branch ? <span className="truncate">{vcs.branch}</span> : null}
      {vcs.prUrl && prContent ? (
        <a className="inline-flex shrink-0 items-center gap-1.5 hover:text-white" href={vcs.prUrl} target="_blank" rel="noreferrer">
          {prContent}
        </a>
      ) : (
        prContent
      )}
    </span>
  );
}

function displayPrState(vcs: VcsContext): "open" | "closed" | "merged" | "draft" | "no-pr" | undefined {
  if (vcs.prState) {
    return vcs.prState;
  }
  if (vcs.remoteStatus === "open" || vcs.remoteStatus === "closed" || vcs.remoteStatus === "merged" || vcs.remoteStatus === "no-pr") {
    return vcs.remoteStatus;
  }
  return undefined;
}
