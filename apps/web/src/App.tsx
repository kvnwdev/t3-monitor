import { useEffect, useMemo, useState } from "react";
import { Monitor, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { statusRank, type ConfigStatus, type DisplayPreferences, type MonitorClient, type MonitorProject, type MonitorTile } from "@codex-monitor/shared";
import { StatusRows, type ProjectTileGroup } from "./components/StatusRows";
import { TopBar } from "./components/TopBar";
import { Button, IconButton, Input, Panel } from "./components/ui";
import { createClient, deleteClient, getConfigStatus, getPreferences, listClients, listProjects, listWatches, pairClient, replaceWatches, updatePreferences } from "./lib/api";
import { useMonitorSocket } from "./lib/use-monitor-socket";

export function App() {
  const route = window.location.pathname === "/setup" ? "setup" : "monitor";
  return route === "setup" ? <SetupPage /> : <MonitorPage />;
}

function MonitorPage() {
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

function groupProjectsByClient(projects: MonitorProject[], clients: MonitorClient[]) {
  const clientsById = new Map(clients.map((client) => [client.id, client]));
  const groupsByClient = new Map<string, { clientId: string; clientLabel: string; projects: MonitorProject[] }>();

  for (const project of projects) {
    const client = clientsById.get(project.clientId);
    const group = groupsByClient.get(project.clientId);
    if (group) {
      group.projects.push(project);
    } else {
      groupsByClient.set(project.clientId, {
        clientId: project.clientId,
        clientLabel: client?.label ?? "Unknown client",
        projects: [project]
      });
    }
  }

  return [...groupsByClient.values()]
    .map((group) => ({
      ...group,
      projects: [...group.projects].sort((left, right) => left.title.localeCompare(right.title))
    }))
    .sort((left, right) => left.clientLabel.localeCompare(right.clientLabel));
}

function defaultGroupTitle(title: string): string {
  return title.replace(/\s+\((remote|local|production runtime)\)$/i, "").trim() || title;
}

function SetupPage() {
  const [config, setConfig] = useState<ConfigStatus | undefined>();
  const [clients, setClients] = useState<MonitorClient[]>([]);
  const [projects, setProjects] = useState<MonitorProject[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [groupTitles, setGroupTitles] = useState<Record<string, string>>({});
  const [preferences, setPreferences] = useState<DisplayPreferences>({ density: "comfortable", showVcsContext: true, archivedFadeMs: 2200 });
  const [label, setLabel] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [pairingCodes, setPairingCodes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | undefined>();

  useEffect(() => {
    void refreshSetup();
  }, []);

  async function refreshSetup() {
    try {
      const [configStatus, clientList, prefs, watches] = await Promise.all([getConfigStatus(), listClients(), getPreferences(), listWatches()]);
      setConfig(configStatus);
      setClients(clientList);
      setPreferences(prefs);
      setSelected(new Set(watches.map((watch) => `${watch.clientId}:${watch.id}`)));
      setGroupTitles(Object.fromEntries(watches.map((watch) => [`${watch.clientId}:${watch.id}`, watch.groupTitle ?? defaultGroupTitle(watch.title)])));
      setProjects(watches);
      const discoveredResults = await Promise.allSettled(clientList.map((client) => listProjects(client.id)));
      const discovered = discoveredResults.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
      setProjects(mergeProjects(discovered, watches));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to load setup.");
    }
  }

  async function handleCreateClient() {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const client = await createClient({ label, endpoint });
      const token = extractPairingToken(endpoint);
      if (token) {
        await pairClient(client.id, token);
      }
      setLabel("");
      setEndpoint("");
      await refreshSetup();
      setNotice(token ? "Client added and paired." : "Client added.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to create client.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePair(clientId: string) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await pairClient(clientId, pairingCodes[clientId] ?? "");
      setPairingCodes((current) => ({ ...current, [clientId]: "" }));
      await refreshSetup();
      setNotice("Client paired.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to pair client.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveWatches() {
    setError(undefined);
    setNotice(undefined);
    try {
      const watches = projects.filter((project) => selected.has(`${project.clientId}:${project.id}`));
      await replaceWatches(
        watches.map((project) => {
          const key = `${project.clientId}:${project.id}`;
          const groupTitle = groupTitles[key]?.trim() || defaultGroupTitle(project.title);
          return { ...project, groupTitle };
        })
      );
      await refreshSetup();
      setNotice("Watches saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save watches.");
    }
  }

  async function handleDeleteClient(clientId: string) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await deleteClient(clientId);
      setPairingCodes((current) => {
        const next = { ...current };
        delete next[clientId];
        return next;
      });
      await refreshSetup();
      setNotice("Client removed.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to remove client.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePreferences() {
    setError(undefined);
    setNotice(undefined);
    try {
      const saved = await updatePreferences(preferences);
      setPreferences(saved);
      setNotice("Display saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save display.");
    }
  }

  return (
    <main className="min-h-dvh bg-zinc-950 text-zinc-50">
      <header className="flex h-14 items-center justify-between border-b border-white/10 px-4">
        <a href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-200">
          <Monitor className="size-4" />
          Codex Monitor
        </a>
      </header>
      <div className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-[1fr_1fr]">
        <Panel className="lg:col-span-2">
          <h1 className="text-xl font-bold">Setup</h1>
          {config && !config.ready ? (
            <div className="mt-4 grid gap-2 text-sm">
              {config.missing.map((key) => (
                <div key={key} className="rounded-md border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-amber-100">
                  Missing {key}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-emerald-300">Configuration ready</p>
          )}
          {error ? (
            <div className="mt-4 rounded-md border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-100">{error}</div>
          ) : null}
          {notice ? (
            <div className="mt-4 rounded-md border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">{notice}</div>
          ) : null}
        </Panel>

        <Panel>
          <h2 className="text-sm font-semibold uppercase text-zinc-400">t3 clients</h2>
          <div className="mt-4 grid gap-3">
            <Input placeholder="Label" value={label} onChange={(event) => setLabel(event.target.value)} />
            <Input placeholder="IP, domain, or pairing URL" value={endpoint} onChange={(event) => setEndpoint(event.target.value)} />
            <Button onClick={handleCreateClient} disabled={busy || !endpoint}>
              <Plus className="size-4" />
              Add client
            </Button>
          </div>
          <div className="mt-6 grid gap-3">
            {clients.map((client) => (
              <div key={client.id} className="rounded-md border border-white/10 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{client.label}</div>
                    <div className="text-xs text-zinc-500">{client.connectionStatus}</div>
                    {client.lastError ? <div className="mt-1 text-xs text-rose-300">{client.lastError}</div> : null}
                  </div>
                  <IconButton title="Remove" onClick={() => void handleDeleteClient(client.id)} disabled={busy}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </div>
                <div className="mt-3 flex gap-2">
                  <Input
                    placeholder="Pairing code"
                    value={pairingCodes[client.id] ?? ""}
                    onChange={(event) => setPairingCodes((current) => ({ ...current, [client.id]: event.target.value }))}
                  />
                  <IconButton title="Pair client" onClick={() => void handlePair(client.id)} disabled={busy || !pairingCodes[client.id]}>
                    <RefreshCw className="size-4" />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <h2 className="text-sm font-semibold uppercase text-zinc-400">Watched projects</h2>
          <div className="mt-4 grid gap-4">
            {groupProjectsByClient(projects, clients).map((clientGroup) => (
              <div key={clientGroup.clientId} className="grid gap-2">
                <div className="text-xs font-semibold uppercase text-zinc-500">{clientGroup.clientLabel}</div>
                {clientGroup.projects.map((project) => {
                  const key = `${project.clientId}:${project.id}`;
                  const isSelected = selected.has(key);
                  return (
                    <div key={key} className="grid gap-3 rounded-md border border-white/10 p-3 text-sm md:grid-cols-[minmax(0,1fr)_14rem] md:items-center">
                      <label className="flex min-w-0 items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(event) => {
                            setSelected((current) => {
                              const next = new Set(current);
                              if (event.target.checked) {
                                next.add(key);
                              } else {
                                next.delete(key);
                              }
                              return next;
                            });
                            if (event.target.checked) {
                              setGroupTitles((current) => ({ ...current, [key]: current[key] ?? defaultGroupTitle(project.title) }));
                            }
                          }}
                        />
                        <span className="truncate font-semibold">{project.title}</span>
                      </label>
                      <Input
                        aria-label={`${project.title} group label`}
                        placeholder="Group label"
                        value={groupTitles[key] ?? ""}
                        disabled={!isSelected}
                        onChange={(event) => setGroupTitles((current) => ({ ...current, [key]: event.target.value }))}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <Button className="mt-4" onClick={handleSaveWatches}>
            <Save className="size-4" />
            Save watches
          </Button>
        </Panel>

        <Panel className="lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase text-zinc-400">Display</h2>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={preferences.showVcsContext}
                onChange={(event) => setPreferences((current) => ({ ...current, showVcsContext: event.target.checked }))}
              />
              Show branch and PR
            </label>
            <label className="flex items-center gap-2 text-sm">
              <span>Fade ms</span>
              <Input
                className="w-32"
                type="number"
                min={0}
                max={15000}
                value={preferences.archivedFadeMs}
                onChange={(event) => setPreferences((current) => ({ ...current, archivedFadeMs: Number(event.target.value) }))}
              />
            </label>
            <Button onClick={handleSavePreferences}>
              <Save className="size-4" />
              Save display
            </Button>
          </div>
        </Panel>
      </div>
    </main>
  );
}

function extractPairingToken(value: string): string | undefined {
  try {
    const url = new URL(value.trim());
    const token = new URLSearchParams(url.hash.replace(/^#/, "")).get("token") ?? url.searchParams.get("token");
    return token?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function mergeProjects(discovered: MonitorProject[], watches: MonitorProject[]): MonitorProject[] {
  const projectsByKey = new Map<string, MonitorProject>();

  for (const project of discovered) {
    projectsByKey.set(`${project.clientId}:${project.id}`, project);
  }

  for (const watch of watches) {
    const key = `${watch.clientId}:${watch.id}`;
    const existing = projectsByKey.get(key);
    projectsByKey.set(key, {
      ...watch,
      ...existing,
      groupTitle: watch.groupTitle ?? existing?.groupTitle
    });
  }

  return [...projectsByKey.values()];
}
