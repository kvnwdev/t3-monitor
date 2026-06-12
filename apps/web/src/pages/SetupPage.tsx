import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, Link2, Monitor, Plus, RefreshCw, Save, Search, Trash2 } from "lucide-react";
import type { ConfigStatus, DisplayPreferences, MonitorClient, MonitorProject, SetupClientProject, SetupSnapshot } from "@codex-monitor/shared";
import { Button, IconButton, Input, Panel } from "../components/ui";
import { createClient, deleteClient, pairClient, replaceWatches, updatePreferences } from "../lib/api";
import { cn } from "../lib/cn";
import { defaultGroupTitle, projectKey, upsertClient, useSetupSnapshot, type SetupProjectRow } from "../lib/setup-state";

type PendingAction = "create-client" | "save-watches" | "save-display";
type PendingClientActions = Record<string, "pair" | "delete" | undefined>;
type InlineStatusState = { tone: "success" | "error" | "pending"; message: string } | undefined;

export function SetupPage() {
  const { data, error, isLoading, isValidating, mutate, projectRows, selectedWatchKeys, initialGroupTitles } = useSetupSnapshot();
  const [pendingAction, setPendingAction] = useState<PendingAction | undefined>();
  const [pendingClientActions, setPendingClientActions] = useState<PendingClientActions>({});
  const [clientStatus, setClientStatus] = useState<InlineStatusState>();
  const [watchStatus, setWatchStatus] = useState<InlineStatusState>();
  const [displayStatus, setDisplayStatus] = useState<InlineStatusState>();

  async function refreshSetup() {
    await mutate();
  }

  async function handleCreateClient(input: { label: string; endpoint: string }) {
    setPendingAction("create-client");
    setClientStatus({ tone: "pending", message: "Adding client..." });
    try {
      const client = await createClient(input);
      await mutate((current) => (current ? { ...current, clients: upsertClient(current.clients, client) } : current), { revalidate: false });

      const token = extractPairingToken(input.endpoint);
      if (token) {
        const pairedClient = await pairClient(client.id, token);
        if (pairedClient) {
          await mutate((current) => (current ? { ...current, clients: upsertClient(current.clients, pairedClient) } : current), { revalidate: false });
        }
      }

      setClientStatus({ tone: "success", message: token ? "Client added and paired." : "Client added." });
      void mutate();
    } catch (caught) {
      setClientStatus({ tone: "error", message: caught instanceof Error ? caught.message : "Failed to add client." });
    } finally {
      setPendingAction(undefined);
    }
  }

  async function handlePairClient(clientId: string, pairingCode: string) {
    setPendingClientAction(clientId, "pair");
    setClientStatus({ tone: "pending", message: "Pairing client..." });
    try {
      const client = await pairClient(clientId, pairingCode);
      if (client) {
        await mutate((current) => (current ? { ...current, clients: upsertClient(current.clients, client) } : current), { revalidate: false });
      }
      setClientStatus({ tone: "success", message: "Client paired." });
      void mutate();
    } catch (caught) {
      setClientStatus({ tone: "error", message: caught instanceof Error ? caught.message : "Failed to pair client." });
    } finally {
      setPendingClientAction(clientId, undefined);
    }
  }

  async function handleDeleteClient(clientId: string) {
    const previous = data;
    setPendingClientAction(clientId, "delete");
    setClientStatus({ tone: "pending", message: "Removing client..." });
    await mutate((current) => (current ? removeClientFromSnapshot(current, clientId) : current), { revalidate: false });

    try {
      await deleteClient(clientId);
      setClientStatus({ tone: "success", message: "Client removed." });
      void mutate();
    } catch (caught) {
      if (previous) {
        await mutate(previous, { revalidate: false });
      }
      setClientStatus({ tone: "error", message: caught instanceof Error ? caught.message : "Failed to remove client." });
    } finally {
      setPendingClientAction(clientId, undefined);
    }
  }

  async function handleSaveWatches(watches: MonitorProject[]) {
    setPendingAction("save-watches");
    setWatchStatus({ tone: "pending", message: "Saving watches..." });

    try {
      await mutate((current) => (current ? applyWatchedProjects(current, watches) : current), { revalidate: false });
      const saved = await replaceWatches(watches);
      await mutate((current) => (current ? applyWatchedProjects(current, saved) : current), { revalidate: false });
      setWatchStatus({ tone: "success", message: "Watches saved." });
      void mutate();
    } catch (caught) {
      setWatchStatus({ tone: "error", message: caught instanceof Error ? caught.message : "Failed to save watches." });
      void mutate();
    } finally {
      setPendingAction(undefined);
    }
  }

  async function handleSavePreferences(preferences: DisplayPreferences) {
    setPendingAction("save-display");
    setDisplayStatus({ tone: "pending", message: "Saving display..." });

    try {
      await mutate((current) => (current ? { ...current, preferences } : current), { revalidate: false });
      const saved = await updatePreferences(preferences);
      await mutate((current) => (current ? { ...current, preferences: saved } : current), { revalidate: false });
      setDisplayStatus({ tone: "success", message: "Display saved." });
      void mutate();
    } catch (caught) {
      setDisplayStatus({ tone: "error", message: caught instanceof Error ? caught.message : "Failed to save display." });
      void mutate();
    } finally {
      setPendingAction(undefined);
    }
  }

  function setPendingClientAction(clientId: string, action: PendingClientActions[string]) {
    setPendingClientActions((current) => ({ ...current, [clientId]: action }));
  }

  const projectDraftKey = useMemo(() => {
    const watchedKey = data?.watchedProjects.map((project) => `${projectKey(project)}:${project.groupTitle ?? ""}`).sort().join("|") ?? "";
    const rowsKey = projectRows.map((project) => project.key).join("|");
    return `${watchedKey}:${rowsKey}`;
  }, [data?.watchedProjects, projectRows]);

  return (
    <main className="min-h-dvh bg-zinc-950 text-zinc-50">
      <SetupHeader config={data?.config} isRefreshing={isValidating} onRefresh={() => void refreshSetup()} />
      <div className="mx-auto grid max-w-7xl gap-4 p-4 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <ReadinessPanel config={data?.config} isLoading={isLoading} error={error} />
          <ClientSettings
            clients={data?.clients ?? []}
            pendingCreate={pendingAction === "create-client"}
            pendingClientActions={pendingClientActions}
            status={clientStatus}
            onCreateClient={handleCreateClient}
            onPairClient={handlePairClient}
            onDeleteClient={handleDeleteClient}
          />
        </div>
        <div className="grid content-start gap-4">
          <ProjectWatchSettings
            key={projectDraftKey}
            rows={projectRows}
            initialSelectedKeys={selectedWatchKeys}
            initialGroupTitles={initialGroupTitles}
            isSaving={pendingAction === "save-watches"}
            status={watchStatus}
            onSave={handleSaveWatches}
          />
          <DisplaySettings
            key={JSON.stringify(data?.preferences)}
            preferences={data?.preferences}
            isSaving={pendingAction === "save-display"}
            status={displayStatus}
            onSave={handleSavePreferences}
          />
        </div>
      </div>
    </main>
  );
}

function SetupHeader({ config, isRefreshing, onRefresh }: { config: ConfigStatus | undefined; isRefreshing: boolean; onRefresh: () => void }) {
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-zinc-950/95 px-4 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <a href="/" className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-zinc-100">
            <Monitor className="size-4 shrink-0" />
            <span className="truncate">Codex Monitor</span>
          </a>
          <StatusPill tone={config?.ready ? "success" : "warning"}>{config?.ready ? "Ready" : "Setup needed"}</StatusPill>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/"
            className="inline-flex h-9 items-center justify-center rounded-md border border-white/10 bg-white/5 px-3 text-sm font-semibold text-zinc-100 transition hover:bg-white/10"
          >
            Open monitor
          </a>
          <IconButton title="Refresh setup" onClick={onRefresh} disabled={isRefreshing}>
            <RefreshCw className={cn("size-4", isRefreshing ? "animate-spin" : undefined)} />
          </IconButton>
        </div>
      </div>
    </header>
  );
}

function ReadinessPanel({ config, isLoading, error }: { config: ConfigStatus | undefined; isLoading: boolean; error: unknown }) {
  return (
    <Panel>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-zinc-100">Setup</h1>
          <p className="mt-1 text-sm text-zinc-500">Runtime configuration and local monitor connections.</p>
        </div>
        {config?.ready ? <CheckCircle2 className="mt-0.5 size-5 text-emerald-300" /> : null}
      </div>
      {isLoading ? <InlineStatus tone="pending" message="Loading setup..." /> : null}
      {error ? <InlineStatus tone="error" message={error instanceof Error ? error.message : "Failed to load setup."} /> : null}
      {config && !config.ready ? (
        <div className="mt-4 grid gap-2 text-sm">
          {config.missing.map((key) => (
            <div key={key} className="rounded-md border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-amber-100">
              Missing {key}
            </div>
          ))}
        </div>
      ) : null}
      {config?.ready ? <InlineStatus tone="success" message="Configuration ready." /> : null}
    </Panel>
  );
}

function ClientSettings({
  clients,
  pendingCreate,
  pendingClientActions,
  status,
  onCreateClient,
  onPairClient,
  onDeleteClient
}: {
  clients: MonitorClient[];
  pendingCreate: boolean;
  pendingClientActions: PendingClientActions;
  status: InlineStatusState;
  onCreateClient: (input: { label: string; endpoint: string }) => Promise<void>;
  onPairClient: (clientId: string, pairingCode: string) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
}) {
  const [label, setLabel] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [pairingCodes, setPairingCodes] = useState<Record<string, string>>({});

  async function submitClient() {
    await onCreateClient({ label, endpoint });
    setLabel("");
    setEndpoint("");
  }

  async function submitPair(clientId: string) {
    await onPairClient(clientId, pairingCodes[clientId] ?? "");
    setPairingCodes((current) => ({ ...current, [clientId]: "" }));
  }

  return (
    <Panel>
      <SectionHeading title="t3 clients" detail={`${clients.length} configured`} />
      {status ? <InlineStatus tone={status.tone} message={status.message} /> : null}
      <div className="mt-4 grid gap-2">
        <Input aria-label="Client label" placeholder="Label" value={label} onChange={(event) => setLabel(event.target.value)} />
        <Input
          aria-label="Client endpoint"
          placeholder="IP, domain, or pairing URL"
          value={endpoint}
          onChange={(event) => setEndpoint(event.target.value)}
        />
        <Button onClick={() => void submitClient()} disabled={pendingCreate || !endpoint.trim()}>
          <Plus className="size-4" />
          {pendingCreate ? "Adding..." : "Add client"}
        </Button>
      </div>
      <div className="mt-5 grid gap-3">
        {clients.map((client) => {
          const pending = pendingClientActions[client.id];
          return (
            <div key={client.id} className="rounded-md border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-zinc-100">{client.label}</div>
                  <div className="mt-1 truncate text-xs text-zinc-500">{client.endpoint}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusPill tone={client.connectionStatus === "connected" ? "success" : client.connectionStatus === "error" ? "error" : "neutral"}>
                      {client.connectionStatus}
                    </StatusPill>
                    {client.lastError ? <span className="text-xs text-rose-300">{client.lastError}</span> : null}
                  </div>
                </div>
                <IconButton title="Remove client" onClick={() => void onDeleteClient(client.id)} disabled={pending === "delete"}>
                  <Trash2 className="size-4" />
                </IconButton>
              </div>
              <div className="mt-3 flex gap-2">
                <Input
                  aria-label={`${client.label} pairing code`}
                  placeholder="Pairing code"
                  value={pairingCodes[client.id] ?? ""}
                  onChange={(event) => setPairingCodes((current) => ({ ...current, [client.id]: event.target.value }))}
                />
                <IconButton
                  title="Pair client"
                  onClick={() => void submitPair(client.id)}
                  disabled={pending === "pair" || !(pairingCodes[client.id] ?? "").trim()}
                >
                  <Link2 className={cn("size-4", pending === "pair" ? "animate-pulse" : undefined)} />
                </IconButton>
              </div>
            </div>
          );
        })}
        {!clients.length ? <div className="rounded-md border border-dashed border-white/10 p-4 text-sm text-zinc-500">No clients configured.</div> : null}
      </div>
    </Panel>
  );
}

function ProjectWatchSettings({
  rows,
  initialSelectedKeys,
  initialGroupTitles,
  isSaving,
  status,
  onSave
}: {
  rows: SetupProjectRow[];
  initialSelectedKeys: Set<string>;
  initialGroupTitles: Record<string, string>;
  isSaving: boolean;
  status: InlineStatusState;
  onSave: (watches: MonitorProject[]) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [selected, setSelected] = useState(() => new Set(initialSelectedKeys));
  const [groupTitles, setGroupTitles] = useState(() => initialGroupTitles);
  const rowsByKey = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows]);
  const filteredGroups = useMemo(() => groupProjectRows(rows, deferredSearch), [rows, deferredSearch]);
  const selectedCount = selected.size;
  const hasChanges = useMemo(() => selectionChanged(initialSelectedKeys, selected) || groupTitlesChanged(initialGroupTitles, groupTitles, selected), [
    groupTitles,
    initialGroupTitles,
    initialSelectedKeys,
    selected
  ]);

  function toggleProject(row: SetupProjectRow, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(row.key);
      } else {
        next.delete(row.key);
      }
      return next;
    });
    if (checked) {
      setGroupTitles((current) => ({ ...current, [row.key]: current[row.key] ?? row.savedGroupTitle ?? defaultGroupTitle(row.title) }));
    }
  }

  function save() {
    const watches = [...selected]
      .map((key) => rowsByKey.get(key))
      .filter((row): row is SetupProjectRow => Boolean(row))
      .map((row) => ({
        id: row.id,
        clientId: row.clientId,
        title: row.title,
        groupTitle: (groupTitles[row.key]?.trim() || defaultGroupTitle(row.title)).slice(0, 120)
      }));
    void onSave(watches);
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading title="Watched projects" detail={`${selectedCount} selected`} />
        <Button onClick={save} disabled={isSaving || !hasChanges}>
          <Save className="size-4" />
          {isSaving ? "Saving..." : hasChanges ? "Save watches" : "Saved"}
        </Button>
      </div>
      {status ? <InlineStatus tone={status.tone} message={status.message} /> : null}
      <label className="mt-4 flex items-center gap-2 rounded-md border border-white/10 bg-zinc-950 px-3 focus-within:border-sky-400">
        <Search className="size-4 text-zinc-500" />
        <input
          className="h-10 min-w-0 flex-1 bg-transparent text-sm text-zinc-50 outline-none placeholder:text-zinc-600"
          placeholder="Search projects"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="mt-4 grid max-h-[min(64rem,calc(100dvh-15rem))] gap-4 overflow-auto pr-1">
        {filteredGroups.map((group) => (
          <div key={group.clientId} className="grid gap-2" style={{ contentVisibility: "auto" }}>
            <div className="flex items-center justify-between gap-3 text-xs font-semibold uppercase text-zinc-500">
              <span className="truncate">{group.clientLabel}</span>
              <span>{group.rows.length}</span>
            </div>
            {group.rows.map((row) => {
              const isSelected = selected.has(row.key);
              return (
                <div
                  key={row.key}
                  className={cn(
                    "grid gap-3 rounded-md border p-3 text-sm md:grid-cols-[minmax(0,1fr)_14rem] md:items-center",
                    isSelected ? "border-sky-400/30 bg-sky-400/5" : "border-white/10 bg-white/[0.03]"
                  )}
                >
                  <label className="flex min-w-0 items-center gap-3">
                    <input type="checkbox" checked={isSelected} onChange={(event) => toggleProject(row, event.target.checked)} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-zinc-100">{row.title}</span>
                      {row.source === "watched" ? <span className="text-xs text-amber-200">Saved, unavailable now</span> : null}
                    </span>
                  </label>
                  <Input
                    aria-label={`${row.title} group label`}
                    placeholder="Group label"
                    value={groupTitles[row.key] ?? ""}
                    disabled={!isSelected}
                    onChange={(event) => setGroupTitles((current) => ({ ...current, [row.key]: event.target.value }))}
                  />
                </div>
              );
            })}
          </div>
        ))}
        {!filteredGroups.length ? <div className="rounded-md border border-dashed border-white/10 p-4 text-sm text-zinc-500">No projects found.</div> : null}
      </div>
    </Panel>
  );
}

function DisplaySettings({
  preferences,
  isSaving,
  status,
  onSave
}: {
  preferences: DisplayPreferences | undefined;
  isSaving: boolean;
  status: InlineStatusState;
  onSave: (preferences: DisplayPreferences) => Promise<void>;
}) {
  const [draft, setDraft] = useState<DisplayPreferences>(() => preferences ?? { density: "comfortable", showVcsContext: true, archivedFadeMs: 2200 });
  const hasChanges = preferences ? JSON.stringify(preferences) !== JSON.stringify(draft) : false;

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading title="Display" detail="Monitor presentation" />
        <Button onClick={() => void onSave(draft)} disabled={isSaving || !hasChanges}>
          <Save className="size-4" />
          {isSaving ? "Saving..." : hasChanges ? "Save display" : "Saved"}
        </Button>
      </div>
      {status ? <InlineStatus tone={status.tone} message={status.message} /> : null}
      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_12rem] sm:items-end">
        <div className="grid gap-2">
          <div className="text-xs font-semibold uppercase text-zinc-500">Density</div>
          <div className="inline-grid grid-cols-2 rounded-md border border-white/10 bg-white/[0.03] p-1">
            {(["comfortable", "compact"] as const).map((density) => (
              <button
                key={density}
                type="button"
                className={cn(
                  "h-8 rounded px-3 text-sm font-semibold capitalize transition",
                  draft.density === density ? "bg-white text-zinc-950" : "text-zinc-400 hover:text-zinc-100"
                )}
                onClick={() => setDraft((current) => ({ ...current, density }))}
              >
                {density}
              </button>
            ))}
          </div>
        </div>
        <label className="grid gap-2 text-sm">
          <span className="text-xs font-semibold uppercase text-zinc-500">Fade ms</span>
          <Input
            type="number"
            min={0}
            max={15000}
            value={draft.archivedFadeMs}
            onChange={(event) => setDraft((current) => ({ ...current, archivedFadeMs: Number(event.target.value) }))}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-200 sm:col-span-2">
          <input
            type="checkbox"
            checked={draft.showVcsContext}
            onChange={(event) => setDraft((current) => ({ ...current, showVcsContext: event.target.checked }))}
          />
          Show branch and PR
        </label>
      </div>
    </Panel>
  );
}

function SectionHeading({ title, detail }: { title: string; detail?: string }) {
  return (
    <div>
      <h2 className="text-sm font-semibold uppercase text-zinc-400">{title}</h2>
      {detail ? <p className="mt-1 text-sm text-zinc-500">{detail}</p> : null}
    </div>
  );
}

function InlineStatus({ tone, message }: { tone: NonNullable<InlineStatusState>["tone"]; message: string }) {
  return (
    <div
      className={cn(
        "mt-3 rounded-md border px-3 py-2 text-sm",
        tone === "success" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-100" : undefined,
        tone === "error" ? "border-rose-400/40 bg-rose-500/10 text-rose-100" : undefined,
        tone === "pending" ? "border-sky-400/30 bg-sky-400/10 text-sky-100" : undefined
      )}
    >
      {message}
    </div>
  );
}

function StatusPill({ tone, children }: { tone: "success" | "warning" | "error" | "neutral"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-full border px-2 text-xs font-semibold capitalize",
        tone === "success" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : undefined,
        tone === "warning" ? "border-amber-300/30 bg-amber-300/10 text-amber-100" : undefined,
        tone === "error" ? "border-rose-400/40 bg-rose-500/10 text-rose-100" : undefined,
        tone === "neutral" ? "border-white/10 bg-white/5 text-zinc-300" : undefined
      )}
    >
      {children}
    </span>
  );
}

function groupProjectRows(rows: SetupProjectRow[], query: string) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const groupsByClient = new Map<string, { clientId: string; clientLabel: string; rows: SetupProjectRow[] }>();

  for (const row of rows) {
    if (normalizedQuery && !`${row.title} ${row.clientLabel}`.toLocaleLowerCase().includes(normalizedQuery)) {
      continue;
    }

    const group = groupsByClient.get(row.clientId);
    if (group) {
      group.rows.push(row);
    } else {
      groupsByClient.set(row.clientId, {
        clientId: row.clientId,
        clientLabel: row.clientLabel,
        rows: [row]
      });
    }
  }

  return [...groupsByClient.values()].sort((left, right) => left.clientLabel.localeCompare(right.clientLabel));
}

function selectionChanged(initial: Set<string>, current: Set<string>): boolean {
  if (initial.size !== current.size) {
    return true;
  }
  for (const key of initial) {
    if (!current.has(key)) {
      return true;
    }
  }
  return false;
}

function groupTitlesChanged(initial: Record<string, string>, current: Record<string, string>, selected: Set<string>): boolean {
  for (const key of selected) {
    if ((initial[key] ?? "").trim() !== (current[key] ?? "").trim()) {
      return true;
    }
  }
  return false;
}

function removeClientFromSnapshot(snapshot: SetupSnapshot, clientId: string): SetupSnapshot {
  return {
    ...snapshot,
    clients: snapshot.clients.filter((client) => client.id !== clientId),
    watchedProjects: snapshot.watchedProjects.filter((project) => project.clientId !== clientId),
    discoveredProjects: snapshot.discoveredProjects.filter((project) => project.clientId !== clientId)
  };
}

function applyWatchedProjects(snapshot: SetupSnapshot, watchedProjects: MonitorProject[]): SetupSnapshot {
  const watchedByKey = new Map(watchedProjects.map((project) => [projectKey(project), project]));
  const projectsByKey = new Map<string, SetupClientProject>();

  for (const project of snapshot.discoveredProjects) {
    const watchedProject = watchedByKey.get(projectKey(project));
    projectsByKey.set(projectKey(project), {
      ...project,
      groupTitle: watchedProject?.groupTitle ?? project.groupTitle,
      source: project.source ?? "discovered"
    });
  }

  for (const project of watchedProjects) {
    const key = projectKey(project);
    if (!projectsByKey.has(key)) {
      projectsByKey.set(key, { ...project, source: "watched" });
    }
  }

  return {
    ...snapshot,
    watchedProjects,
    discoveredProjects: [...projectsByKey.values()]
  };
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
