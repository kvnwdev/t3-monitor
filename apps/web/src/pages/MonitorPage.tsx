import { useMemo } from "react";
import { Monitor } from "lucide-react";
import { statusRank, type MonitorTile } from "@codex-monitor/shared";
import { StatusRows, type ProjectTileGroup } from "../components/StatusRows";
import { TopBar } from "../components/TopBar";
import { useMonitorSocket } from "../lib/use-monitor-socket";

export function MonitorPage() {
  const { state, tiles, connected } = useMonitorSocket();
  const groups = useMemo(() => groupTilesByProject(tiles), [tiles]);

  return (
    <main className="min-h-dvh bg-zinc-950 text-zinc-50">
      <TopBar clients={state.clients} socketConnected={connected} />
      <section className="p-4">
        {tiles.length ? (
          <StatusRows groups={groups} />
        ) : (
          <div className="grid min-h-[calc(100dvh-5.5rem)] place-items-center text-center text-zinc-500">
            <div>
              <Monitor className="mx-auto mb-4 size-12" />
              <p className="text-lg font-semibold text-zinc-300">No live threads</p>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function groupTilesByProject(tiles: MonitorTile[]): ProjectTileGroup[] {
  const groupsByKey = new Map<string, ProjectTileGroup>();
  const clientLabelsByKey = new Map<string, Set<string>>();

  for (const tile of tiles) {
    const projectTitle = tile.groupTitle?.trim() || tile.projectTitle;
    const key = projectTitle.toLocaleLowerCase();
    const group = groupsByKey.get(key);
    if (group) {
      group.tiles.push(tile);
    } else {
      groupsByKey.set(key, {
        key,
        projectTitle,
        clientLabel: tile.clientLabel,
        tiles: [tile]
      });
    }
    const clientLabels = clientLabelsByKey.get(key) ?? new Set<string>();
    clientLabels.add(tile.clientLabel);
    clientLabelsByKey.set(key, clientLabels);
  }

  return [...groupsByKey.values()]
    .map((group) => ({
      ...group,
      clientLabel: formatClientLabels(clientLabelsByKey.get(group.key) ?? new Set()),
      tiles: [...group.tiles].sort((left, right) => statusRank[left.status] - statusRank[right.status] || left.title.localeCompare(right.title))
    }))
    .sort(compareProjectGroups);
}

function compareProjectGroups(left: ProjectTileGroup, right: ProjectTileGroup): number {
  const leftWorkingAt = latestStatusTimestamp(left.tiles, "working");
  const rightWorkingAt = latestStatusTimestamp(right.tiles, "working");
  if (leftWorkingAt || rightWorkingAt) {
    return rightWorkingAt - leftWorkingAt || left.projectTitle.localeCompare(right.projectTitle);
  }

  const leftBestStatus = Math.min(...left.tiles.map((tile) => statusRank[tile.status]));
  const rightBestStatus = Math.min(...right.tiles.map((tile) => statusRank[tile.status]));
  if (leftBestStatus !== rightBestStatus) {
    return leftBestStatus - rightBestStatus;
  }

  return latestTileTimestamp(right.tiles) - latestTileTimestamp(left.tiles) || left.projectTitle.localeCompare(right.projectTitle);
}

function latestStatusTimestamp(tiles: MonitorTile[], status: MonitorTile["status"]): number {
  return latestTileTimestamp(tiles.filter((tile) => tile.status === status));
}

function latestTileTimestamp(tiles: MonitorTile[]): number {
  return Math.max(0, ...tiles.map((tile) => (tile.updatedAt ? Date.parse(tile.updatedAt) || 0 : 0)));
}

function formatClientLabels(labels: Set<string>): string {
  const ordered = [...labels].sort((left, right) => left.localeCompare(right));
  if (ordered.length <= 2) {
    return ordered.join(" + ");
  }
  return `${ordered.length} clients`;
}
