import { z } from "zod";

export const monitorStatusSchema = z.enum(["waiting", "working", "error", "completed", "idle"]);
export type MonitorStatus = z.infer<typeof monitorStatusSchema>;

export const clientConnectionStatusSchema = z.enum(["connected", "offline", "connecting", "error"]);
export type ClientConnectionStatus = z.infer<typeof clientConnectionStatusSchema>;

export const vcsContextSchema = z.object({
  cwd: z.string().optional(),
  branch: z.string().optional(),
  prNumber: z.number().int().positive().optional(),
  prState: z.enum(["open", "closed", "merged", "draft"]).optional(),
  prTitle: z.string().optional(),
  prUrl: z.string().optional(),
  prBaseRef: z.string().optional(),
  prHeadRef: z.string().optional(),
  remoteStatus: z.enum(["unknown", "no-pr", "open", "closed", "merged"]).optional()
});
export type VcsContext = z.infer<typeof vcsContextSchema>;

export const monitorClientSchema = z.object({
  id: z.string(),
  label: z.string(),
  endpoint: z.string(),
  connectionStatus: clientConnectionStatusSchema,
  lastConnectedAt: z.string().datetime().optional(),
  lastError: z.string().optional()
});
export type MonitorClient = z.infer<typeof monitorClientSchema>;

export const monitorProjectSchema = z.object({
  id: z.string(),
  clientId: z.string(),
  title: z.string(),
  groupTitle: z.string().trim().min(1).max(120).optional()
});
export type MonitorProject = z.infer<typeof monitorProjectSchema>;

export const setupClientProjectSchema = monitorProjectSchema.extend({
  source: z.enum(["discovered", "watched"]).optional()
});
export type SetupClientProject = z.infer<typeof setupClientProjectSchema>;

export const latestTurnSchema = z.object({
  id: z.string(),
  state: z.enum(["queued", "running", "completed", "error"]),
  summary: z.string().optional(),
  updatedAt: z.string().datetime().optional()
});
export type LatestTurn = z.infer<typeof latestTurnSchema>;

export const sessionSummarySchema = z.object({
  id: z.string(),
  status: z.enum(["starting", "running", "idle", "completed", "error"]).optional()
});
export type SessionSummary = z.infer<typeof sessionSummarySchema>;

export const threadSignalsSchema = z.object({
  hasPendingApprovals: z.boolean().default(false),
  hasPendingUserInput: z.boolean().default(false),
  hasActionableProposedPlan: z.boolean().default(false)
});
export type ThreadSignals = z.infer<typeof threadSignalsSchema>;

export const monitorThreadSchema = z.object({
  id: z.string(),
  clientId: z.string(),
  projectId: z.string(),
  title: z.string(),
  archived: z.boolean(),
  session: sessionSummarySchema.optional(),
  latestTurn: latestTurnSchema.optional(),
  signals: threadSignalsSchema,
  vcs: vcsContextSchema.optional(),
  updatedAt: z.string().datetime().optional()
});
export type MonitorThread = z.infer<typeof monitorThreadSchema>;

export const displayPreferencesSchema = z.object({
  density: z.enum(["comfortable", "compact"]).default("comfortable"),
  showVcsContext: z.boolean().default(true),
  archivedFadeMs: z.number().int().min(0).max(15000).default(2200)
});
export type DisplayPreferences = z.infer<typeof displayPreferencesSchema>;

export const monitorTileSchema = z.object({
  threadId: z.string(),
  clientId: z.string(),
  projectId: z.string(),
  status: monitorStatusSchema,
  title: z.string(),
  clientLabel: z.string(),
  projectTitle: z.string(),
  groupTitle: z.string().optional(),
  vcs: vcsContextSchema.optional(),
  archived: z.boolean().default(false),
  fadingOut: z.boolean().default(false),
  updatedAt: z.string().datetime().optional()
});
export type MonitorTile = z.infer<typeof monitorTileSchema>;

export const monitorSnapshotSchema = z.object({
  sequence: z.number().int().nonnegative(),
  clients: z.array(monitorClientSchema),
  projects: z.array(monitorProjectSchema),
  threads: z.array(monitorThreadSchema),
  preferences: displayPreferencesSchema
});
export type MonitorSnapshot = z.infer<typeof monitorSnapshotSchema>;

export const monitorEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("snapshot"), sequence: z.number().int().nonnegative(), snapshot: monitorSnapshotSchema }),
  z.object({ type: z.literal("clientUpserted"), sequence: z.number().int().nonnegative(), client: monitorClientSchema }),
  z.object({ type: z.literal("clientRemoved"), sequence: z.number().int().nonnegative(), clientId: z.string() }),
  z.object({ type: z.literal("projectUpserted"), sequence: z.number().int().nonnegative(), project: monitorProjectSchema }),
  z.object({ type: z.literal("projectRemoved"), sequence: z.number().int().nonnegative(), clientId: z.string(), projectId: z.string() }),
  z.object({ type: z.literal("threadUpserted"), sequence: z.number().int().nonnegative(), thread: monitorThreadSchema }),
  z.object({ type: z.literal("threadRemoved"), sequence: z.number().int().nonnegative(), clientId: z.string(), threadId: z.string() }),
  z.object({ type: z.literal("threadArchived"), sequence: z.number().int().nonnegative(), clientId: z.string(), threadId: z.string() }),
  z.object({ type: z.literal("vcsContextUpdated"), sequence: z.number().int().nonnegative(), clientId: z.string(), threadId: z.string(), vcs: vcsContextSchema }),
  z.object({ type: z.literal("preferencesUpdated"), sequence: z.number().int().nonnegative(), preferences: displayPreferencesSchema })
]);
export type MonitorEvent = z.infer<typeof monitorEventSchema>;

export const configStatusSchema = z.object({
  ready: z.boolean(),
  missing: z.array(z.string()),
  flags: z.object({
    githubClientId: z.boolean(),
    githubClientSecret: z.boolean(),
    authSecret: z.boolean(),
    codexMonitorSecret: z.boolean(),
    githubAllowedUsers: z.boolean()
  })
});
export type ConfigStatus = z.infer<typeof configStatusSchema>;

export const setupSnapshotSchema = z.object({
  config: configStatusSchema,
  clients: z.array(monitorClientSchema),
  watchedProjects: z.array(monitorProjectSchema),
  discoveredProjects: z.array(setupClientProjectSchema),
  preferences: displayPreferencesSchema
});
export type SetupSnapshot = z.infer<typeof setupSnapshotSchema>;

export const userSessionSchema = z.object({
  authenticated: z.boolean(),
  user: z
    .object({
      id: z.string().optional(),
      name: z.string().optional(),
      email: z.string().email().optional(),
      githubUsername: z.string().optional()
    })
    .optional()
});
export type UserSession = z.infer<typeof userSessionSchema>;
